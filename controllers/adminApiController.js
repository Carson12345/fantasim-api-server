const Game = require('../models/game');
const GameRun = require('../models/game_run');
const Message = require('../models/message');

/**
 * GET /api/admin-api/games
 * Returns all games with optional status filter.
 * Query params: ?status=draft|published|archived
 */
exports.getAllGames = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) {
      filter.status = req.query.status;
    }

    const games = await Game.find(filter)
      .sort({ created_at: -1 })
      .lean();

    res.json({ count: games.length, games });
  } catch (error) {
    console.error('Admin API - getAllGames error:', error);
    res.status(500).json({ error: 'Internal Server Error', message: error.message });
  }
};

/**
 * GET /api/admin-api/games/:game_id/runs
 * Returns all game runs for a given game ID.
 * Query params: ?status=waiting|active|completed|abandoned
 */
exports.getGameRuns = async (req, res) => {
  try {
    const { game_id } = req.params;

    const game = await Game.findById(game_id).lean();
    if (!game) {
      return res.status(404).json({ error: 'Not Found', message: `Game ${game_id} not found` });
    }

    const filter = { game_id };
    if (req.query.status) {
      filter.status = req.query.status;
    }

    const runs = await GameRun.find(filter)
      .sort({ created_at: -1 })
      .lean();

    res.json({ game_id, game_title: game.title, count: runs.length, runs });
  } catch (error) {
    console.error('Admin API - getGameRuns error:', error);
    res.status(500).json({ error: 'Internal Server Error', message: error.message });
  }
};

/**
 * GET /api/admin-api/runs/:run_id/details
 * Returns all messages and scenes for a given game run ID,
 * along with the run metadata.
 */
exports.getRunDetails = async (req, res) => {
  try {
    const { run_id } = req.params;

    const run = await GameRun.findById(run_id).lean();
    if (!run) {
      return res.status(404).json({ error: 'Not Found', message: `GameRun ${run_id} not found` });
    }

    const game = await Game.findById(run.game_id).lean();

    const messages = await Message.find({ game_run_id: run_id })
      .sort({ seq: 1 })
      .lean();

    const scenes = messages.filter(m => m.speaker_type === 'scene');

    res.json({
      run,
      game: game ? { _id: game._id, title: game.title, description: game.description } : null,
      message_count: messages.length,
      scene_count: scenes.length,
      messages,
      scenes,
    });
  } catch (error) {
    console.error('Admin API - getRunDetails error:', error);
    res.status(500).json({ error: 'Internal Server Error', message: error.message });
  }
};

/**
 * GET /api/admin-api/help
 * Returns detailed documentation for LLMs on how to use these admin APIs.
 */
exports.help = async (req, res) => {
  const baseUrl = `${req.protocol}://${req.get('host')}`;

  const documentation = {
    title: 'Fantasim Admin API Documentation',
    description:
      'These APIs provide read-only admin access to the Fantasim platform data. ' +
      'They are intended for use by other systems and LLMs to query game data, game run sessions, and message/scene histories.',
    authentication: {
      method: 'Bearer Token',
      header: 'Authorization: Bearer <ADMIN_API_KEY>',
      description:
        'Every request must include the Authorization header with the admin API key. ' +
        'The key is a static secret shared with authorized systems.',
      example_curl: `curl -H "Authorization: Bearer YOUR_API_KEY" ${baseUrl}/api/admin-api/games`,
    },
    endpoints: [
      {
        name: 'List All Games',
        method: 'GET',
        path: '/api/admin-api/games',
        description:
          'Returns all games in the system. Use this to discover available games and their metadata.',
        query_parameters: [
          {
            name: 'status',
            type: 'string',
            required: false,
            values: ['draft', 'published', 'archived'],
            description: 'Filter games by status. If omitted, returns all games.',
          },
        ],
        response_fields: {
          count: 'Number of games returned',
          games: 'Array of game objects containing all game configuration data',
        },
        example: `GET ${baseUrl}/api/admin-api/games?status=published`,
        response_example: {
          count: 2,
          games: [
            {
              _id: '...',
              title: 'Space Explorer',
              status: 'published',
              description: '...',
              creator_user_id: '...',
              difficulty: 3,
              age_range: { min: 8, max: 16 },
              estimated_minutes: 15,
              tags: ['space', 'adventure'],
              goals: [{ goal_id: '...', title: '...', type: 'boolean', critical: true }],
              ai_characters: [{ character_id: '...', display_name: '...', personality_prompt: '...' }],
              '...': 'more fields',
            },
          ],
        },
      },
      {
        name: 'Get Game Runs by Game ID',
        method: 'GET',
        path: '/api/admin-api/games/:game_id/runs',
        description:
          'Returns all game run sessions for a specific game. Use this to see how many times a game has been played and the outcome of each session.',
        path_parameters: [
          {
            name: 'game_id',
            type: 'string (MongoDB ObjectId)',
            required: true,
            description: 'The _id of the game. Obtain from the List All Games endpoint.',
          },
        ],
        query_parameters: [
          {
            name: 'status',
            type: 'string',
            required: false,
            values: ['waiting', 'active', 'completed', 'abandoned'],
            description: 'Filter runs by status. If omitted, returns all runs.',
          },
        ],
        response_fields: {
          game_id: 'The game ID queried',
          game_title: 'Title of the game',
          count: 'Number of runs returned',
          runs: 'Array of game run objects with player info, scores, status, outcome, etc.',
        },
        example: `GET ${baseUrl}/api/admin-api/games/6651a3f2e4b0c12345abcdef/runs?status=completed`,
        response_example: {
          game_id: '6651a3f2e4b0c12345abcdef',
          game_title: 'Space Explorer',
          count: 1,
          runs: [
            {
              _id: '...',
              status: 'completed',
              outcome: 'success',
              current_turn: 12,
              players: [{ user_id: '...', display_name: 'Alice', status: 'active' }],
              scores: {},
              resources: [{ resource_id: 'fuel', label: 'Fuel', value: 30, unit: 'liters' }],
              goal_status: [{ goal_id: '...', title: 'Reach Mars', value: true }],
              started_at: '2025-01-15T10:00:00Z',
              ended_at: '2025-01-15T10:25:00Z',
              '...': 'more fields',
            },
          ],
        },
      },
      {
        name: 'Get Run Details (Messages & Scenes)',
        method: 'GET',
        path: '/api/admin-api/runs/:run_id/details',
        description:
          'Returns the full conversation history for a game run, including all messages and scene descriptions. ' +
          'Messages are ordered by sequence number. Scenes are messages with speaker_type="scene".',
        path_parameters: [
          {
            name: 'run_id',
            type: 'string (MongoDB ObjectId)',
            required: true,
            description: 'The _id of the game run. Obtain from the Get Game Runs endpoint.',
          },
        ],
        response_fields: {
          run: 'The full game run object with status, players, scores, outcome, etc.',
          game: 'Summary of the parent game (id, title, description)',
          message_count: 'Total number of messages in the run',
          scene_count: 'Number of scene-type messages',
          messages:
            'Array of all messages ordered by seq. Each message has: role (system/assistant/user), ' +
            'speaker_type (player/ai_character/narrator/judge/scene), speaker_name, content, and meta ' +
            '(which may include image_url, video_url, resources_snapshot, goal_updates).',
          scenes: 'Filtered array containing only scene-type messages for convenience.',
        },
        example: `GET ${baseUrl}/api/admin-api/runs/6651b7a2e4b0c12345abcdef/details`,
        response_example: {
          run: { _id: '...', status: 'completed', outcome: 'success', '...': 'more fields' },
          game: { _id: '...', title: 'Space Explorer', description: '...' },
          message_count: 24,
          scene_count: 3,
          messages: [
            {
              seq: 1,
              role: 'assistant',
              speaker_type: 'scene',
              speaker_name: 'Scene',
              content: 'You find yourself on the bridge of the starship...',
              meta: { image_url: 'https://...', image_prompt: 'A starship bridge with...' },
            },
            {
              seq: 2,
              role: 'assistant',
              speaker_type: 'narrator',
              speaker_name: 'Narrator',
              content: 'What do you do?',
              meta: {},
            },
            {
              seq: 3,
              role: 'user',
              speaker_type: 'player',
              speaker_name: 'Alice',
              content: 'I check the navigation console.',
              meta: {},
            },
          ],
          scenes: [
            {
              seq: 1,
              role: 'assistant',
              speaker_type: 'scene',
              content: 'You find yourself on the bridge of the starship...',
            },
          ],
        },
      },
      {
        name: 'API Help',
        method: 'GET',
        path: '/api/admin-api/help',
        description: 'Returns this documentation. Use it to understand how to call the other endpoints.',
      },
    ],
    usage_workflow: [
      '1. Authenticate: Include "Authorization: Bearer <ADMIN_API_KEY>" in every request header.',
      '2. Discover games: Call GET /api/admin-api/games to list all games. Optionally filter by status.',
      '3. Explore runs: Pick a game _id and call GET /api/admin-api/games/:game_id/runs to see all play sessions.',
      '4. Inspect a run: Pick a run _id and call GET /api/admin-api/runs/:run_id/details to get the full message history and scene data.',
    ],
    notes: [
      'All endpoints are read-only (GET). No data is modified.',
      'All responses are JSON.',
      'MongoDB ObjectId strings are used as identifiers (24-character hex strings).',
      'Timestamps are in ISO 8601 format.',
      'Scene messages are identified by speaker_type="scene" in the messages array.',
      'The meta field on messages may contain image_url, video_url, image_prompt, resources_snapshot, and goal_updates.',
    ],
  };

  res.json(documentation);
};
