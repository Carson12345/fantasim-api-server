const Character = require('../models/character');
const CharacterSnapshot = require('../models/character_snapshot');
const User = require('../models/user');
const { chatCompletion } = require('../utils/llm');
const { generateImage } = require('../utils/fal');
const { saveToS3 } = require('../utils/s3');
const { deductCredits } = require('../utils/credits');
const { v4: uuidv4 } = require('uuid');

const SNAPSHOT_CREDIT_COST = 5;

const STYLE_PROMPT_MAP = {
  cinematic: 'cinematic realistic style, detailed lighting, film quality',
  anime: 'anime style, cel-shaded, vibrant colors, clean lines',
  cartoon: 'cartoon style, bold outlines, bright colors, playful',
  'pixel-art': 'pixel art style, retro 16-bit, clean pixels',
  watercolor: 'watercolor painting style, soft edges, artistic brushstrokes',
};

function calculateAge(birthday) {
  if (!birthday) return null;
  const today = new Date();
  const birth = new Date(birthday);
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

function buildCharacterContext(character) {
  const age = calculateAge(character.birthday);
  const location = [character.current_city, character.current_country].filter(Boolean).join(', ');
  const parts = [
    `Name: ${character.name}`,
    age !== null ? `Age: ${age}` : null,
    character.description ? `About: ${character.description}` : null,
    location ? `Lives in: ${location}` : null,
    character.job_title ? `Job: ${character.job_title}` : null,
    character.job_description ? `Job details: ${character.job_description}` : null
  ];
  return parts.filter(Boolean).join('\n');
}

function getDayBoundsUTC(dateStr, timeZone = 'UTC') {
  const ref = new Date(dateStr + 'T00:00:00Z');
  const utcRepr = new Date(ref.toLocaleString('en-US', { timeZone: 'UTC' }));
  const tzRepr = new Date(ref.toLocaleString('en-US', { timeZone }));
  const offsetMs = utcRepr - tzRepr;

  const dayStart = new Date(ref.getTime() + offsetMs);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1);
  return { dayStart, dayEnd };
}

function getTimeContext(timezone = 'America/New_York') {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(now).map((p) => [p.type, p.value])
  );

  const dayOfWeek = parts.weekday;
  const month = parts.month;
  const dayOfMonth = parseInt(parts.day, 10);
  const year = parseInt(parts.year, 10);
  const hour = parseInt(parts.hour, 10);
  const minutes = parts.minute;

  const MONTH_TO_NUM = { January: 0, February: 1, March: 2, April: 3, May: 4, June: 5, July: 6, August: 7, September: 8, October: 9, November: 10, December: 11 };
  const monthNum = MONTH_TO_NUM[month] ?? 0;

  const SEASONS = [
    [11, 1, 'winter'], [2, 4, 'spring'], [5, 7, 'summer'], [8, 10, 'autumn'],
  ];
  const season = SEASONS.find(([start, end]) =>
    start <= end ? monthNum >= start && monthNum <= end : monthNum >= start || monthNum <= end
  )?.[2] || 'winter';

  let timeOfDay;
  if (hour >= 5 && hour < 9) timeOfDay = 'early morning';
  else if (hour >= 9 && hour < 12) timeOfDay = 'morning';
  else if (hour >= 12 && hour < 14) timeOfDay = 'around lunchtime';
  else if (hour >= 14 && hour < 17) timeOfDay = 'afternoon';
  else if (hour >= 17 && hour < 20) timeOfDay = 'evening';
  else if (hour >= 20 && hour < 23) timeOfDay = 'night';
  else timeOfDay = 'late night';

  const dayIndex = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(dayOfWeek);
  const isWeekend = dayIndex === 0 || dayIndex === 6;
  const isWorkHours = !isWeekend && hour >= 9 && hour < 18;
  const isFriday = dayIndex === 5;
  const isMondayMorning = dayIndex === 1 && hour >= 5 && hour < 12;

  const formatted = `${dayOfWeek}, ${month} ${dayOfMonth}, ${year} — ${hour}:${minutes} ${timeOfDay} (${timezone}, ${season})`;

  return { dayOfWeek, month, dayOfMonth, year, season, timeOfDay, isWeekend, isWorkHours, isFriday, isMondayMorning, hour, timezone, formatted };
}

const DESCRIPTION_SYSTEM_PROMPT = `You are simulating the daily life of a fictional character in real-time. Your job is to determine what this character would REALISTICALLY be doing RIGHT NOW based on:

1. The current day of the week and time of day — this is THE MOST IMPORTANT FACTOR
2. Their job, age, and lifestyle
3. Their recent activity history for narrative continuity

BE PRACTICAL AND MUNDANE. Real life is mostly routine and unglamorous:
- Weekday 7-8am → alarm going off, groggily brushing teeth, rushing out the door, grabbing coffee
- Weekday 9am-12pm → at work: answering emails, in a meeting, staring at a screen, making small talk with coworkers
- Weekday 12-1pm → lunch break: eating a sad desk salad, walking to a nearby restaurant, scrolling phone while eating
- Weekday 1-5pm → back to work: afternoon slump, more meetings, trying to focus, counting down the clock
- Weekday 5-7pm → commuting home, stuck in traffic, squeezing into a crowded train, picking up groceries
- Weekday 7-10pm → cooking dinner (or ordering takeout), watching TV, doing dishes, doom-scrolling, calling family
- Weekday 10pm-12am → getting ready for bed, reading, scrolling phone in bed, falling asleep on the couch
- Late night 12am-6am → sleeping (this is the most likely answer for most characters)
- Weekend morning → sleeping in, laundry, cleaning the apartment, brunch with a friend
- Weekend afternoon → running errands, grocery shopping, gym, hobby time, napping
- Weekend evening → going out with friends, cooking something nicer, movie night, video games

DO NOT make every moment exciting or dramatic. Most of life is ordinary. Characters should spend most of their time doing BORING things — because that's realistic. Only occasionally should something mildly interesting happen (a funny interaction with a coworker, finding a good song, a minor annoyance).

If the character has a job, they MUST be working during standard work hours on weekdays unless there's a specific reason not to (sick day, vacation, etc.).

Your response must be valid JSON with exactly two fields:
- "rationale": A brief explanation (2-3 sentences) of WHY you chose this activity for this character at this specific time. Reference the day/time, their job, and any relevant recent history. This is for debugging purposes.
- "description": A 2-3 paragraph vivid but REALISTIC narrative of what the character is doing right now. Include small sensory details (the hum of the AC, the taste of lukewarm coffee, the sound of typing). Keep the activity grounded and plausible for the specific day and time. Build on recent history for continuity — don't repeat the same activities.`;

const IMAGE_PROMPT_SYSTEM_PROMPT = `You are a camera operator on a reality TV show that follows someone's daily life. Given a description of what a character is currently doing, generate an image prompt that captures this moment like a reality show would film it.

REALITY SHOW CAMERA RULES:
- Candid, observational angles — the subject is NOT posing, NOT looking at the camera
- Over-the-shoulder shots, slightly-too-far telephoto lens, peering through a doorway or window, shot from across the room
- Handheld camera feel — slightly imperfect framing, not perfectly centered
- Natural ambient lighting ONLY — harsh fluorescent office lights, warm kitchen lights, the blue glow of a phone screen in a dark room, flat daylight from a window. NO dramatic cinematic lighting, NO golden hour glow unless it's actually that time
- Slightly voyeuristic — we're watching a real moment unfold, like a hidden camera
- Think: The Office talking-head b-roll, Big Brother house cameras, Terrace House observational shots
- Include mundane environmental details: messy desk, half-eaten food, rumpled clothes, cluttered counter
- NOT cinematic, NOT dramatic, NOT heroic, NOT glamorous, NOT perfectly composed
- NEVER include any text, watermarks, or words in the image

CLOTHING IS CRITICAL — you MUST describe what the character is wearing based on the activity and time of day. People change clothes! Examples:
- Sleeping / just woke up → old t-shirt and shorts, pajamas, tank top, messy hair
- Working in an office → business casual, collared shirt, blouse, slacks
- Working from home → hoodie, sweatpants, no shoes
- Gym / exercise → athletic wear, sneakers, headband
- Going out at night → nicer outfit, jacket, jeans
- Cooking at home → casual clothes, maybe an apron
- Lounging / watching TV → oversized hoodie, sweatpants, blanket
ALWAYS specify clothing explicitly in the prompt. Do NOT rely on the reference image's outfit — the character changes clothes throughout the day like a real person.

The image should feel like a screenshot from a reality TV episode — slightly unglamorous, completely candid, a real unguarded moment.

Your response must be valid JSON with exactly one field:
- "image_prompt": A detailed image generation prompt capturing the scene in reality-show documentary style. Include the character's physical appearance, SPECIFIC CLOTHING appropriate for the activity, setting details, camera angle/distance/framing, natural lighting source, and the candid unposed action.`;

/**
 * Public - list characters with simulation enabled, each with their latest snapshot.
 */
exports.listPublicCharacters = async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 12, 30);

    const characters = await Character.find({ simulation_enabled: true })
      .select('-user_id')
      .sort({ updated_at: -1 })
      .limit(limit)
      .lean();

    if (characters.length === 0) return res.json([]);

    const characterIds = characters.map((c) => c._id);

    const latestSnapshots = await CharacterSnapshot.aggregate([
      { $match: { character_id: { $in: characterIds }, image_url: { $ne: null } } },
      { $sort: { snapshot_time: -1 } },
      { $group: { _id: '$character_id', snapshot: { $first: '$$ROOT' } } },
    ]);

    const snapshotMap = Object.fromEntries(
      latestSnapshots.map((s) => [s._id.toString(), s.snapshot])
    );

    const result = characters
      .map((c) => ({
        ...c,
        latest_snapshot: snapshotMap[c._id.toString()] || null,
      }))
      .filter((c) => c.latest_snapshot);

    res.json(result);
  } catch (err) {
    console.error('listPublicCharacters error:', err);
    res.status(500).json({ error: 'Failed to list characters' });
  }
};

/**
 * Public - get character info for the life simulation page.
 * Excludes user_id for privacy.
 */
exports.getCharacterPublic = async (req, res) => {
  try {
    const character = await Character.findOne({
      _id: req.params.characterId,
      simulation_enabled: true,
    }).lean();

    if (!character) {
      return res.status(404).json({ error: 'Character not found' });
    }

    const owner = await User.findOne({ user_id: character.user_id }).select('credits').lean();
    character.insufficient_credits = !owner || owner.credits < SNAPSHOT_CREDIT_COST;

    res.json(character);
  } catch (err) {
    console.error('getCharacterPublic error:', err);
    res.status(500).json({ error: 'Failed to get character' });
  }
};

/**
 * Public - get snapshots for a character, optionally filtered by date.
 * Query params: date (YYYY-MM-DD), page (default 1), limit (default 20)
 */
exports.getSnapshots = async (req, res) => {
  try {
    const { characterId } = req.params;
    const { date, page = 1, limit = 20 } = req.query;

    const character = await Character.findOne({
      _id: characterId,
      simulation_enabled: true,
    }).lean();
    if (!character) {
      return res.status(404).json({ error: 'Character not found' });
    }

    const query = { character_id: characterId };

    if (date) {
      const tz = character.timezone || 'UTC';
      const { dayStart, dayEnd } = getDayBoundsUTC(date, tz);
      query.snapshot_time = { $gte: dayStart, $lte: dayEnd };
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [snapshots, total] = await Promise.all([
      CharacterSnapshot.find(query)
        .sort({ snapshot_time: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      CharacterSnapshot.countDocuments(query),
    ]);

    res.json({
      snapshots,
      total,
      page: parseInt(page),
      total_pages: Math.ceil(total / parseInt(limit)),
    });
  } catch (err) {
    console.error('getSnapshots error:', err);
    res.status(500).json({ error: 'Failed to get snapshots' });
  }
};

/**
 * Public - get the list of dates that have snapshots for a character.
 */
exports.getSnapshotDates = async (req, res) => {
  try {
    const { characterId } = req.params;

    const character = await Character.findOne({
      _id: characterId,
      simulation_enabled: true,
    }).lean();
    if (!character) {
      return res.status(404).json({ error: 'Character not found' });
    }

    const tz = character.timezone || 'UTC';
    const dates = await CharacterSnapshot.aggregate([
      { $match: { character_id: character._id } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$snapshot_time', timezone: tz },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: -1 } },
    ]);

    res.json(dates.map((d) => ({ date: d._id, count: d.count })));
  } catch (err) {
    console.error('getSnapshotDates error:', err);
    res.status(500).json({ error: 'Failed to get snapshot dates' });
  }
};

/**
 * Admin - generate snapshots for all characters with simulation_enabled.
 * Processes sequentially to avoid rate limits.
 */
exports.generateSnapshots = async (req, res) => {
  try {
    const characters = await Character.find({ simulation_enabled: true }).lean();

    if (characters.length === 0) {
      return res.json({ message: 'No characters with simulation enabled', generated: 0 });
    }

    res.json({
      message: `Starting to generate snapshots for ${characters.length} characters`
    });

    const results = [];

    for (const character of characters) {
      try {
        await deductCredits(
          character.user_id,
          SNAPSHOT_CREDIT_COST,
          'Character life snapshot',
          { character_id: character._id, feature: 'character_snapshot' }
        );

        const snapshot = await generateSnapshotForCharacter(character);
        results.push({ character_id: character._id, name: character.name, success: true, snapshot_id: snapshot._id });
      } catch (err) {
        if (err.message === 'Insufficient credits') {
          console.log(`Skipping snapshot for character ${character._id} (${character.name}): insufficient credits`);
          results.push({ character_id: character._id, name: character.name, success: false, insufficient_credits: true, error: 'Insufficient credits' });
          continue;
        }
        console.error(`Failed to generate snapshot for character ${character._id}:`, err);
        results.push({ character_id: character._id, name: character.name, success: false, error: err.message });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const insufficientCount = results.filter((r) => r.insufficient_credits).length;
  } catch (err) {
    console.error('generateSnapshots error:', err);
    res.status(500).json({ error: 'Failed to generate snapshots' });
  }
};

async function generateSnapshotForCharacter(character) {
  const recentSnapshots = await CharacterSnapshot.find({ character_id: character._id })
    .sort({ snapshot_time: -1 })
    .limit(3)
    .lean();

  const characterContext = buildCharacterContext(character);
  const styleHint = STYLE_PROMPT_MAP[character.style_preset] || STYLE_PROMPT_MAP.cinematic;
  const time = getTimeContext(character.timezone);

  let historyBlock = 'No previous activity recorded.';
  if (recentSnapshots.length > 0) {
    historyBlock = recentSnapshots
      .reverse()
      .map((s) => `[${new Date(s.snapshot_time).toISOString()}] ${s.description}`)
      .join('\n\n');
  }

  // --- Step 1: Generate realistic description ---
  const descriptionPrompt = `Character Profile:
${characterContext}

Recent Activity (oldest first):
${historyBlock}

Current time: ${time.formatted}
Day of the week: ${time.dayOfWeek}
Season: ${time.season}
Is it a weekend? ${time.isWeekend ? 'Yes' : 'No'}
Is it within typical work hours (9am-6pm)? ${time.isWorkHours ? 'Yes' : 'No'}${time.isFriday ? '\nIt\'s Friday — the character may be winding down, looking forward to the weekend, or making plans.' : ''}${time.isMondayMorning ? '\nIt\'s Monday morning — the character is likely starting the work week (possibly reluctantly).' : ''}

Consider the season and weather that's typical for this time of year in their location when describing the setting and clothing.

Based on who this character is and what time/day it is RIGHT NOW, what would they realistically be doing at this exact moment? Be practical and grounded. Output valid JSON with "rationale" and "description" fields.`;

  const descResponse = await chatCompletion(
    [
      { role: 'system', content: DESCRIPTION_SYSTEM_PROMPT },
      { role: 'user', content: descriptionPrompt },
    ],
    'google/gemini-3-flash-preview',
    { response_format: { type: 'json_object' } }
  );

  const descContent = descResponse.choices?.[0]?.message?.content;
  if (!descContent) throw new Error('Description LLM returned no content');

  const descParsed = JSON.parse(descContent);
  if (!descParsed.description || !descParsed.rationale) {
    throw new Error('Description LLM response missing required fields');
  }

  // --- Step 2: Generate reality-show style image prompt ---
  const hasReferenceImage = !!character.image_url;
  const imagePromptRequest = `Visual rendering style: ${styleHint}
${hasReferenceImage ? 'NOTE: A reference photo of this character will be provided to the image generator for face consistency. You do NOT need to describe their face in detail. HOWEVER, you MUST explicitly describe what they are WEARING right now — the reference image shows a default outfit that should be IGNORED. Describe realistic clothing appropriate for what they are doing at this time of day.' : ''}

Here is what the character is doing right now:
${descParsed.description}

Time of day: ${time.formatted}

Generate a reality-show camera angle image prompt for this scene. Remember: candid, unposed, voyeuristic framing — like we're watching a documentary about this person's life. Output valid JSON with an "image_prompt" field.`;

  const imgResponse = await chatCompletion(
    [
      { role: 'system', content: IMAGE_PROMPT_SYSTEM_PROMPT },
      { role: 'user', content: imagePromptRequest },
    ],
    'google/gemini-3-flash-preview',
    { response_format: { type: 'json_object' } }
  );

  const imgContent = imgResponse.choices?.[0]?.message?.content;
  if (!imgContent) throw new Error('Image prompt LLM returned no content');

  const imgParsed = JSON.parse(imgContent);
  if (!imgParsed.image_prompt) {
    throw new Error('Image prompt LLM response missing "image_prompt" field');
  }

  const imageOptions = character.image_url
    ? { model: 'fal-ai/gpt-image-1.5/edit', image_urls: [character.image_url] }
    : {};
  const imageResult = await generateImage(imgParsed.image_prompt, imageOptions);
  const imageUrl = imageResult.images?.[0]?.url;

  let cdnUrl = null;
  if (imageUrl) {
    const key = `files_output/character-snapshots/${character._id}/${uuidv4()}.png`;
    cdnUrl = await saveToS3(imageUrl, key);
  }

  const snapshot = await CharacterSnapshot.create({
    character_id: character._id,
    description: descParsed.description,
    rationale: descParsed.rationale,
    image_prompt: imgParsed.image_prompt,
    image_url: cdnUrl,
    snapshot_time: new Date(),
  });

  return snapshot;
}
