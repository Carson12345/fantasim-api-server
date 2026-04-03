# Fantasim Admin API Guide

These APIs provide **read-only** admin access to the Fantasim platform data. They are designed for external systems to query game data, game run sessions, and full message/scene histories.

---

## Authentication

All requests require a static API key passed via the `Authorization` header.

```
Authorization: Bearer <ADMIN_API_KEY>
```

If the key is missing or invalid, the API returns `401 Unauthorized` or `403 Forbidden`.

---

## Base URL

```
https://api.evovo.ai/api/admin-api
```

For local development:

```
https://api.evovo.ai/api/admin-api
```

---

## Endpoints

### 1. List All Games

Retrieve all games in the system. Optionally filter by status.

**Request**

```
GET /api/admin-api/games
```

| Query Param | Type   | Required | Values                            | Description                                   |
|-------------|--------|----------|-----------------------------------|-----------------------------------------------|
| `status`    | string | No       | `draft`, `published`, `archived`  | Filter by game status. Omit to return all.     |

**Example**

```bash
curl -H "Authorization: Bearer YOUR_API_KEY" \
  "https://api.evovo.ai/api/admin-api/games?status=published"
```

**Response**

```json
{
  "count": 2,
  "games": [
    {
      "_id": "6651a3f2e4b0c12345abcdef",
      "title": "Space Explorer",
      "status": "published",
      "description": "Explore the galaxy and complete missions.",
      "creator_user_id": "uid_abc123",
      "difficulty": 3,
      "age_range": { "min": 8, "max": 16 },
      "estimated_minutes": 15,
      "tags": ["space", "adventure"],
      "goals": [
        { "goal_id": "g1", "title": "Reach Mars", "type": "boolean", "critical": true }
      ],
      "ai_characters": [
        { "character_id": "c1", "display_name": "Captain Nova", "personality_prompt": "..." }
      ],
      "created_at": "2025-01-10T08:00:00Z",
      "updated_at": "2025-01-12T14:30:00Z"
    }
  ]
}
```

**Key game fields:**

| Field               | Description                                                  |
|---------------------|--------------------------------------------------------------|
| `_id`               | Unique game identifier (MongoDB ObjectId)                    |
| `title`             | Game name                                                    |
| `status`            | `draft`, `published`, or `archived`                          |
| `visibility`        | `public` or `invite_only`                                    |
| `description`       | Game description                                             |
| `cover_image_url`   | URL to the game's cover image                                |
| `initial_scene`     | Object with `image_url`, `video_url`, `description`, `message` |
| `difficulty`        | Difficulty level (number)                                    |
| `age_range`         | `{ min, max }` recommended age range                        |
| `estimated_minutes` | Estimated play time                                          |
| `tags`              | Array of tag strings                                         |
| `max_players`       | Maximum players per session                                  |
| `main_context`      | Background context for the AI                                |
| `goals`             | Array of goal objects (`goal_id`, `title`, `type`, `critical`) |
| `fail_triggers`     | Array of failure condition objects                            |
| `starting_resources`| Array of resource objects (`resource_id`, `label`, `initial_value`, `unit`) |
| `ai_characters`     | Array of AI character configs                                |
| `system_prompt`     | System prompt used for the AI                                |
| `creator_user_id`   | Firebase UID of the game creator                             |
| `created_at`        | ISO 8601 creation timestamp                                  |
| `updated_at`        | ISO 8601 last update timestamp                               |

---

### 2. Get Game Runs by Game ID

Retrieve all play sessions (runs) for a specific game.

**Request**

```
GET /api/admin-api/games/:game_id/runs
```

| Path Param | Type   | Required | Description                                      |
|------------|--------|----------|--------------------------------------------------|
| `game_id`  | string | Yes      | The `_id` of the game (from the List All Games endpoint) |

| Query Param | Type   | Required | Values                                    | Description                              |
|-------------|--------|----------|-------------------------------------------|------------------------------------------|
| `status`    | string | No       | `waiting`, `active`, `completed`, `abandoned` | Filter by run status. Omit to return all. |

**Example**

```bash
curl -H "Authorization: Bearer YOUR_API_KEY" \
  "https://api.evovo.ai/api/admin-api/games/6651a3f2e4b0c12345abcdef/runs?status=completed"
```

**Response**

```json
{
  "game_id": "6651a3f2e4b0c12345abcdef",
  "game_title": "Space Explorer",
  "count": 1,
  "runs": [
    {
      "_id": "6651b7a2e4b0c12345abcdef",
      "game_id": "6651a3f2e4b0c12345abcdef",
      "status": "completed",
      "outcome": "success",
      "host_user_id": "uid_abc123",
      "players": [
        { "user_id": "uid_abc123", "display_name": "Alice", "status": "active", "joined_at": "2025-01-15T10:00:00Z" }
      ],
      "current_turn": 12,
      "resources": [
        { "resource_id": "fuel", "label": "Fuel", "value": 30, "unit": "liters" }
      ],
      "goal_status": [
        { "goal_id": "g1", "title": "Reach Mars", "type": "boolean", "value": true, "critical": true }
      ],
      "scores": {},
      "started_at": "2025-01-15T10:00:00Z",
      "ended_at": "2025-01-15T10:25:00Z",
      "created_at": "2025-01-15T09:58:00Z",
      "updated_at": "2025-01-15T10:25:00Z"
    }
  ]
}
```

**Key run fields:**

| Field              | Description                                                  |
|--------------------|--------------------------------------------------------------|
| `_id`              | Unique run identifier                                        |
| `game_id`          | Parent game ID                                               |
| `status`           | `waiting`, `active`, `completed`, or `abandoned`             |
| `outcome`          | `success`, `partial`, `failed`, or `null`                    |
| `end_reason`       | `completed`, `critical_failure`, `player_quit`, `abandoned`, or `null` |
| `host_user_id`     | Firebase UID of the host player                              |
| `players`          | Array of player objects with `user_id`, `display_name`, `status` |
| `current_turn`     | Current/final turn number                                    |
| `resources`        | Current resource values                                      |
| `goal_status`      | Current goal values and completion                           |
| `scores`           | Score data (structure varies by game)                        |
| `model`            | AI model used (e.g. `gpt-4o`)                               |
| `started_at`       | When the game session started                                |
| `ended_at`         | When the game session ended                                  |

---

### 3. Get Run Details (Messages & Scenes)

Retrieve the full conversation history for a game run, including all messages and scene descriptions.

**Request**

```
GET /api/admin-api/runs/:run_id/details
```

| Path Param | Type   | Required | Description                                          |
|------------|--------|----------|------------------------------------------------------|
| `run_id`   | string | Yes      | The `_id` of the game run (from the Get Game Runs endpoint) |

**Example**

```bash
curl -H "Authorization: Bearer YOUR_API_KEY" \
  "https://api.evovo.ai/api/admin-api/runs/6651b7a2e4b0c12345abcdef/details"
```

**Response**

```json
{
  "run": {
    "_id": "6651b7a2e4b0c12345abcdef",
    "status": "completed",
    "outcome": "success",
    "current_turn": 12,
    "players": [{ "user_id": "uid_abc123", "display_name": "Alice", "status": "active" }],
    "resources": [{ "resource_id": "fuel", "label": "Fuel", "value": 30, "unit": "liters" }],
    "goal_status": [{ "goal_id": "g1", "title": "Reach Mars", "value": true }]
  },
  "game": {
    "_id": "6651a3f2e4b0c12345abcdef",
    "title": "Space Explorer",
    "description": "Explore the galaxy and complete missions."
  },
  "message_count": 24,
  "scene_count": 3,
  "messages": [
    {
      "seq": 1,
      "role": "assistant",
      "speaker_type": "scene",
      "speaker_name": "Scene",
      "content": "You find yourself on the bridge of the starship...",
      "meta": {
        "image_url": "https://cdn.example.com/scene1.jpg",
        "image_prompt": "A starship bridge with holographic displays..."
      },
      "created_at": "2025-01-15T10:00:01Z"
    },
    {
      "seq": 2,
      "role": "assistant",
      "speaker_type": "narrator",
      "speaker_name": "Narrator",
      "content": "The ship hums quietly. What do you do?",
      "meta": {},
      "created_at": "2025-01-15T10:00:02Z"
    },
    {
      "seq": 3,
      "role": "user",
      "speaker_type": "player",
      "speaker_name": "Alice",
      "content": "I check the navigation console.",
      "meta": {},
      "created_at": "2025-01-15T10:00:30Z"
    }
  ],
  "scenes": [
    {
      "seq": 1,
      "role": "assistant",
      "speaker_type": "scene",
      "speaker_name": "Scene",
      "content": "You find yourself on the bridge of the starship...",
      "meta": { "image_url": "https://cdn.example.com/scene1.jpg" }
    }
  ]
}
```

**Message fields:**

| Field          | Description                                                         |
|----------------|---------------------------------------------------------------------|
| `seq`          | Sequence number (messages are ordered by this)                      |
| `role`         | `system`, `assistant`, or `user`                                    |
| `speaker_type` | `player`, `ai_character`, `narrator`, `judge`, or `scene`          |
| `speaker_id`   | ID of the speaker (user ID or character ID)                        |
| `speaker_name` | Display name of the speaker                                        |
| `content`      | The message text                                                   |
| `meta`         | Object that may contain `image_url`, `video_url`, `image_prompt`, `resources_snapshot`, `goal_updates` |
| `created_at`   | ISO 8601 timestamp                                                 |

**Scenes** are simply messages where `speaker_type = "scene"`. They are returned both in the `messages` array (in order) and separately in the `scenes` array for convenience.

---

### 4. API Help (JSON)

Returns the same documentation as a JSON object. Useful for LLMs or programmatic discovery.

```
GET /api/admin-api/help
```

```bash
curl -H "Authorization: Bearer YOUR_API_KEY" \
  "https://api.evovo.ai/api/admin-api/help"
```

---

## Typical Workflow

1. **List games** — call `GET /api/admin-api/games` to see all available games. Use `?status=published` to narrow down.
2. **Pick a game** — note its `_id` from the response.
3. **List runs** — call `GET /api/admin-api/games/:game_id/runs` to see all play sessions for that game.
4. **Inspect a run** — pick a run `_id` and call `GET /api/admin-api/runs/:run_id/details` to get the full message history and scene data.

---

## Error Responses

All errors follow this format:

```json
{
  "error": "Error Type",
  "message": "Human-readable description"
}
```

| Status | Meaning                                    |
|--------|--------------------------------------------|
| `401`  | Missing or malformed Authorization header  |
| `403`  | Invalid API key                            |
| `404`  | Game or GameRun not found                  |
| `500`  | Internal server error                      |

---

## Notes

- All endpoints are **read-only** (`GET`). No data is modified.
- All responses are **JSON**.
- IDs are **MongoDB ObjectId** strings (24-character hex, e.g. `6651a3f2e4b0c12345abcdef`).
- Timestamps are in **ISO 8601** format.
- The `meta` field on messages may contain media URLs, resource snapshots, and goal update data.
