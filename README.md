# Real Estate COO System

A comprehensive Chief Operating Officer system for real estate teams that tracks 50+ KPIs across 8 business units using the Lofty CRM API.

## 🎯 Overview

The Real Estate COO System provides executive-level visibility into your real estate team's performance. It automatically collects data from Lofty CRM, calculates key performance indicators, generates reports, and alerts you to issues requiring attention.

## 📊 Business Units Covered

1. **Inside Sales (ISA)** - Call metrics, appointments, conversion rates
2. **Marketing** - Lead generation, source ROI, campaign performance
3. **Recruiting** - Agent acquisition, retention, growth metrics
4. **Customer Conversion** - Pipeline velocity, closing rates, DOM/DIM
5. **Agent Engagement** - Activity levels, task completion, meeting attendance
6. **Finance** - Revenue, commission, profitability tracking
7. **Customer Service** - Response times, satisfaction, issue resolution
8. **Pipeline Management** - Stage conversion rates, velocity, forecasting

## 🚀 Quick Start

### Prerequisites

- Node.js 18+ installed
- Lofty CRM API key
- SQLite (included with Node.js)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/realestateos/COO.git
   cd COO
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   # Edit .env with your Lofty API credentials
   ```

4. **Initialize the database**
   ```bash
   npm run seed
   ```

5. **Run your first report**
   ```bash
   npm run daily
   ```

## 🔧 Configuration

### Environment Variables (.env)

```env
# Lofty API Configuration
LOFTY_API_KEY=your_api_key_here
LOFTY_BASE_URL=https://api.lofty.com/v1.0/

# System Settings
TIMEZONE=America/Phoenix
DATA_RETENTION_DAYS=365
LOG_LEVEL=info

# Alert Settings
SLA_RESPONSE_MINUTES=30
ALERT_EMAIL=ops@yourteam.com
ENABLE_EMAIL_ALERTS=false

# Report Settings
DAILY_REPORT_HOUR=8
WEEKLY_REPORT_DAY=1
WEEKLY_REPORT_HOUR=9

# Dashboard Settings
DASHBOARD_PORT=3000
DASHBOARD_REFRESH_SECONDS=300

# Database
DB_PATH=./data/coo.db

# Feature Flags
ENABLE_REAL_TIME_ALERTS=true
ENABLE_YOY_COMPARISONS=true
ENABLE_FORECASTING=true
```

### KPI Targets (config/kpi-targets.json)

Edit this file to set your team's specific targets. All KPIs are configurable.

## 📈 Usage

### Daily Morning Brief

Generate the daily standup report:

```bash
npm run daily
```

This outputs:
- Critical alerts requiring immediate action
- Yesterday's performance vs targets
- Today's priorities
- ISA scoreboard

### Weekly COO Report

Generate the comprehensive weekly executive report:

```bash
npm run weekly
```

This includes:
- All KPIs with YoY comparisons
- ISA efficiency rankings
- Lead source ROI analysis
- Pipeline velocity trends
- Revenue forecasting

### Real-Time Monitoring

Run the heartbeat for continuous monitoring:

```bash
npm start
```

This will:
- Poll Lofty API hourly for updates
- Check for SLA breaches every 15 minutes
- Generate alerts when thresholds are crossed

### Web Dashboard

Open the dashboard in your browser:

```bash
npm run dashboard
# Then open: src/dashboard/index.html
```

Or serve it with any static file server:

```bash
npx serve src/dashboard
```

## 🏗️ Architecture

```
COO/
├── src/
│   ├── api/lofty.js          # Lofty CRM API client
│   ├── kpi/                  # KPI calculation modules
│   │   ├── inside-sales.js
│   │   ├── conversion.js
│   │   ├── marketing.js
│   │   ├── recruiting.js
│   │   ├── finance.js
│   │   ├── engagement.js
│   │   └── customer-service.js
│   ├── reports/              # Report generators
│   │   ├── daily-brief.js
│   │   ├── weekly-coo.js
│   │   └── alerts.js
│   ├── dashboard/            # Web dashboard
│   │   └── index.html
│   └── utils/                # Utilities & storage
│       ├── calculations.js
│       └── storage.js
├── config/
│   └── kpi-targets.json      # Target values
├── data/                     # SQLite database (gitignored)
├── heartbeat.js              # Main scheduler
└── package.json
```

## 📊 KPI Reference

### Inside Sales KPIs

| KPI | Target | Frequency |
|-----|--------|-----------|
| Calls per ISA | 100/day | Daily |
| Talk time per ISA | 6 hours/day | Daily |
| Appointments set per ISA | 3/day, 15/week | Daily/Weekly |
| Contact-to-appointment rate | 50% | Weekly |
| Lead response time | <30 min | Real-time |
| Appointment show rate | 70% | Weekly |

### Customer Conversion KPIs

| KPI | Description |
|-----|-------------|
| Leads by source | Track volume per lead source |
| Appointments set by source | Which sources convert to appointments |
| Buyers/sellers signed | Count by source and agent |
| Pending sales | Count and total value |
| Days in market (DIM) | Time from buyer sign to closing |
| Days on market (DOM) | Time from listing to contract |
| Success rate | % closed before expiration |

### Pipeline KPIs

| Stage | Conversion Target |
|-------|-------------------|
| Lead → Contact | 25% |
| Contact → Appointment | 50% |
| Appointment → Signed | 40% |
| Signed → Pending | 80% |
| Pending → Closed | 95% |

## 🔌 Lofty API Integration

### Supported Endpoints

- `GET /leads` - Pull all leads with filters
- `GET /leads/{id}` - Individual lead details
- `GET /calls` - Call history and metrics
- `GET /communication/text` - Text message logs
- `GET /communication/email` - Email history
- `GET /tasks` - Task completion data
- `GET /appointments` - Appointment data
- `GET /systemLogs` - Pipeline stage changes
- `GET /transactions` - Deal data
- `GET /team/members` - Agent roster
- `GET /salesAgent/workingLeads` - AI-handled leads

### Rate Limiting

The system respects Lofty's rate limits:
- 100 requests per minute
- Automatic retry with exponential backoff
- Request queuing for bulk operations

## 🚨 Alert System

### Alert Types

1. **SLA Breach** - Lead untouched for >30 minutes
2. **Performance** - KPI below target by >10%
3. **Trend** - Negative trend for 3+ consecutive days
4. **Anomaly** - Unusual spike or drop detected
5. **Stalled Deal** - Deal stuck in stage >7 days

### Alert Channels

- Console output (default)
- Email (configurable)
- Dashboard notification feed
- Webhook (for Slack/Teams integration)

## 🧪 Testing

Run the test suite:

```bash
npm test
```

Generate sample data for testing:

```bash
npm run seed
```

## 📝 Scheduled Execution

### Using Cron (Linux/Mac)

```bash
# Daily report at 8:00 AM
0 8 * * * cd /path/to/COO && npm run daily

# Weekly report on Mondays at 9:00 AM
0 9 * * 1 cd /path/to/COO && npm run weekly

# Heartbeat every 15 minutes
*/15 * * * * cd /path/to/COO && npm start
```

### Using Task Scheduler (Windows)

Create tasks that run:
- `node src/reports/daily-brief.js` daily at 8:00 AM
- `node src/reports/weekly-coo.js` Mondays at 9:00 AM

### Using PM2 (Recommended)

```bash
# Install PM2
npm install -g pm2

# Start heartbeat
pm2 start heartbeat.js --name coo-heartbeat -- --continuous

# Save PM2 config
pm2 save
pm2 startup
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details

## 🆘 Support

For issues and questions:
- Open an issue on GitHub
- Contact: support@realestateos.com

## 🗺️ Roadmap

- [ ] Integration with additional CRMs (Follow Up Boss, Chime)
- [ ] Advanced forecasting with ML
- [ ] Mobile app for dashboard
- [ ] Slack/Teams bot integration
- [ ] Custom report builder
- [ ] Agent mobile scorecards

---

Built with ❤️ by Real Estate OS
