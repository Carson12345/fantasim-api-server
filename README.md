# CurLab API

A Node.js Express API server for LLM calls and Stripe subscription management, integrating with MongoDB Atlas and Supabase authentication.

## Features

- 🤖 **LLM Integration**: Support for OpenAI GPT models, Google Gemini, and Anthropic Claude
- 💳 **Stripe Subscriptions**: Complete subscription management (create, list, cancel, pause, resume, update)
- 🗄️ **MongoDB Atlas**: Primary database for application data
- 🔐 **Supabase Auth**: User authentication and management
- 📊 **Usage Tracking**: Monitor LLM API usage and costs
- 🔒 **Security**: Rate limiting, input validation, and proper error handling
- 📈 **Health Monitoring**: Comprehensive health checks and metrics

## Prerequisites

- Node.js 20+
- MongoDB Atlas account
- Supabase account
- API keys for OpenAI, Google AI, and Anthropic
- Stripe account

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd curlab-api
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables:
```bash
cp .env.example .env
```

4. Update `.env` with your actual API keys and connection strings:
```env
# Database
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/curlab?retryWrites=true&w=majority

# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

# LLM API Keys
OPENAI_API_KEY=sk-your-openai-key
GOOGLE_API_KEY=your-google-gemini-key
ANTHROPIC_API_KEY=sk-ant-your-anthropic-key

# Stripe
STRIPE_SECRET_KEY=sk_test_your-stripe-secret-key
STRIPE_PUBLISHABLE_KEY=pk_test_your-stripe-publishable-key
STRIPE_WEBHOOK_SECRET=whsec_your-webhook-secret
```

5. Start the development server:
```bash
npm run dev
```

## Deployment

### Heroku
For detailed Heroku deployment instructions, see [DEPLOYMENT.md](./DEPLOYMENT.md).

Quick deployment:
```bash
# Login and create app
heroku login
heroku create your-app-name

# Set environment variables (see DEPLOYMENT.md for full list)
heroku config:set NODE_ENV=production
heroku config:set MONGODB_URI="your-connection-string"
# ... add all other environment variables

# Deploy
git push heroku main
```

## API Endpoints

### Health Checks

- `GET /api/health` - Basic health check
- `GET /api/health/detailed` - Detailed health check with service status
- `GET /api/health/metrics` - System metrics

### LLM APIs

- `POST /api/llm/chat` - Send prompt to LLM
- `GET /api/llm/models` - Get available models
- `GET /api/llm/usage/:userId` - Get usage statistics

#### Example LLM Request:
```json
{
  "prompt": "What is the capital of France?",
  "model": "gpt-3.5-turbo",
  "max_tokens": 1000,
  "temperature": 0.7
}
```

### Stripe Subscription APIs

- `POST /api/stripe/create-customer` - Create Stripe customer
- `POST /api/stripe/create-subscription` - Create subscription
- `GET /api/stripe/subscriptions/:customerId` - List customer subscriptions
- `PUT /api/stripe/subscription/:subscriptionId/cancel` - Cancel subscription
- `PUT /api/stripe/subscription/:subscriptionId/pause` - Pause subscription
- `PUT /api/stripe/subscription/:subscriptionId/resume` - Resume subscription
- `PUT /api/stripe/subscription/:subscriptionId/update` - Update subscription
- `GET /api/stripe/prices` - Get available prices
- `POST /api/stripe/create-checkout-session` - Create checkout session
- `GET /api/stripe/subscription/:subscriptionId` - Get subscription details
- `POST /api/stripe/webhook` - Handle Stripe webhooks

## Authentication

All protected routes require a Bearer token in the Authorization header:

```
Authorization: Bearer <supabase-jwt-token>
```

Get the token from Supabase client:
```javascript
const { data: { session } } = await supabase.auth.getSession();
const token = session.access_token;
```

## Supported LLM Models

### OpenAI
- `gpt-3.5-turbo`
- `gpt-4`
- `gpt-4-turbo`

### Google
- `gemini-pro`

### Anthropic
- `claude-3-haiku`
- `claude-3-sonnet`
- `claude-3-opus`

## Database Schema

### Usage Collection
Tracks LLM API usage:
```javascript
{
  userId: String,
  provider: String, // 'openai', 'google', 'anthropic'
  model: String,
  tokensUsed: Number,
  promptLength: Number,
  responseLength: Number,
  timestamp: Date,
  cost: Number,
  metadata: Object
}
```

### Subscription Collection
Tracks Stripe subscriptions:
```javascript
{
  subscriptionId: String,
  customerId: String,
  userId: String,
  priceId: String,
  status: String,
  currentPeriodStart: Date,
  currentPeriodEnd: Date,
  cancelAtPeriodEnd: Boolean,
  metadata: Object
}
```

## Error Handling

The API returns standardized error responses:

```json
{
  "error": "Error Type",
  "message": "Human readable message",
  "details": "Additional details (in development)"
}
```

Common HTTP status codes:
- `400` - Bad Request (validation errors)
- `401` - Unauthorized (invalid/missing token)
- `403` - Forbidden (insufficient permissions)
- `404` - Not Found
- `429` - Too Many Requests (rate limit exceeded)
- `500` - Internal Server Error

## Rate Limiting

- **Global**: 100 requests per 15 minutes per IP
- Applied to all `/api/*` routes

## Security Features

- Helmet for security headers
- CORS configuration
- Request size limits (10MB)
- Input validation with express-validator
- Supabase JWT verification
- Environment variable validation

## Development

Run in development mode with auto-reload:
```bash
npm run dev
```

Run tests:
```bash
npm test
```

## Production Deployment

1. Set `NODE_ENV=production` in environment
2. Use proper MongoDB Atlas connection string
3. Configure Stripe webhook endpoints
4. Set up proper logging and monitoring
5. Use a process manager like PM2

## Environment Variables

Required environment variables:

| Variable | Description |
|----------|-------------|
| `PORT` | Server port (default: 3000) |
| `NODE_ENV` | Environment (development/production) |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key |
| `OPENAI_API_KEY` | OpenAI API key |
| `GOOGLE_API_KEY` | Google AI API key |
| `ANTHROPIC_API_KEY` | Anthropic API key |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook secret |

## License

MIT 