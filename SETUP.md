# Email Planning Tool Setup

## Environment Variables

Create a `.env` file in the root directory with the following variables:

```bash
# Database (already configured via Prisma)
DB_URL="your-database-connection-string"

# OpenAI API Key (required for email generation)
OPENAI_API_KEY="your-openai-api-key-here"

# Shopify (configured by Shopify CLI)
SHOPIFY_API_KEY=""
SHOPIFY_API_SECRET=""
SHOPIFY_SCOPES=""
SHOPIFY_APP_URL=""
```

## Required Setup Steps

1. **Get OpenAI API Key**
   - Sign up at https://platform.openai.com/
   - Create an API key
   - Add it to your `.env` file

2. **Database Setup**
   - The database is already configured via Prisma
   - Run `npx prisma migrate dev` to apply migrations

3. **Shopify App Setup**
   - Configure your Shopify app via Shopify CLI
   - The app will automatically set Shopify environment variables

## Features Implemented

### ✅ Home Page
- Plan title input
- Month selection
- Collection picker (Shopify App Bridge)
- Email frequency (1-7 per week)
- Generate button with backend integration
- Form validation and error handling
- Success/error toasts
- CSV download functionality

### ✅ Settings Page
- Store details (name, email, phone, industry, website)
- Content preferences (brand voice, owner name, brand name, include/exclude words, length, custom instructions)
- Database persistence
- Loading states
- Form validation

### ✅ Generated Email Plans Page
- Real-time data from database
- Status badges (Completed, Processing, Failed, Pending)
- Email count display
- Empty state handling

### ✅ Backend Services
- Email generation with OpenAI GPT-4
- Product fetching from Shopify Admin API
- Email scheduling algorithm
- CSV export functionality
- Database persistence

## Email Generation Algorithm

The system implements a sophisticated email planning algorithm:

1. **Product Fetching**: Retrieves all products from the selected collection
2. **Week Calculation**: Determines all weeks that intersect the selected month
3. **Email Scheduling**: Distributes emails evenly across weeks based on frequency
4. **Product Rotation**: Rotates through products to avoid repetition within the same week
5. **Content Generation**: Uses OpenAI to generate personalized email content based on brand settings
6. **Database Storage**: Saves generation requests and results
7. **CSV Export**: Provides downloadable email plan spreadsheet

## Usage

1. **Configure Settings**: Set up your brand voice and preferences in Settings
2. **Create Plan**: Use the Home page to create a new email plan
3. **Generate**: Click Generate to create personalized email content
4. **Download**: Get your email plan as a CSV file
5. **Track**: View all generated plans in the Generated Email Plans page

## Technical Stack

- **Frontend**: Remix, React, TypeScript, Shopify Polaris
- **Backend**: Node.js, Prisma, PostgreSQL
- **AI**: OpenAI GPT-4
- **Shopify**: Admin API, App Bridge
- **Export**: CSV generation
