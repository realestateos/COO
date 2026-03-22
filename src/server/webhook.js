/**
 * Webhook Server
 * Express.js server to receive Lofty webhooks in real-time
 * Replaces polling with event-driven architecture
 */

const express = require('express');
const crypto = require('crypto');
const AlertRouter = require('../notifications/alert-router');
const Storage = require('../utils/storage');
const { log } = require('../utils/calculations');

class WebhookServer {
  constructor(port = process.env.WEBHOOK_PORT || 3001) {
    this.app = express();
    this.port = port;
    this.storage = new Storage();
    this.alertRouter = new AlertRouter();
    this.webhookSecret = process.env.LOFTY_WEBHOOK_SECRET;
    
    this.setupMiddleware();
    this.setupRoutes();
  }

  /**
   * Configure Express middleware
   */
  setupMiddleware() {
    // JSON parsing
    this.app.use(express.json({ 
      limit: '10mb',
      verify: (req, res, buf) => {
        req.rawBody = buf;
      }
    }));

    // Signature verification
    this.app.use('/webhook', (req, res, next) => {
      if (!this.webhookSecret) {
        log('Webhook secret not configured, skipping verification', 'warn');
        return next();
      }

      const signature = req.headers['x-lofty-signature'];
      if (!signature) {
        return res.status(401).json({ error: 'Missing signature' });
      }

      const computed = crypto
        .createHmac('sha256', this.webhookSecret)
        .update(req.rawBody)
        .digest('hex');

      if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(computed))) {
        log('Invalid webhook signature received', 'error');
        return res.status(401).json({ error: 'Invalid signature' });
      }

      next();
    });

    // Request logging
    this.app.use((req, res, next) => {
      log(`${req.method} ${req.path}`, 'debug');
      next();
    });
  }

  /**
   * Configure webhook routes
   */
  setupRoutes() {
    // Health check
    this.app.get('/health', (req, res) => {
      res.json({ 
        status: 'healthy', 
        timestamp: new Date().toISOString(),
        version: process.env.npm_package_version || '1.0.0'
      });
    });

    // Lead webhook - new lead created
    this.app.post('/webhook/lead', async (req, res) => {
      try {
        const { event, lead } = req.body;
        
        log(`Lead webhook received: ${event} for lead ${lead?.id}`, 'debug');
        
        // Store event
        this.storage.saveSnapshot('webhook_lead', {
          event,
          lead,
          receivedAt: new Date().toISOString()
        });

        // Process based on event type
        switch (event) {
          case 'lead.created':
            await this.handleNewLead(lead);
            break;
          case 'lead.updated':
            await this.handleLeadUpdate(lead);
            break;
          case 'lead.assigned':
            await this.handleLeadAssigned(lead);
            break;
          default:
            log(`Unknown lead event: ${event}`, 'warn');
        }

        res.status(200).json({ received: true, processed: true });
      } catch (error) {
        log(`Lead webhook error: ${error.message}`, 'error');
        res.status(500).json({ error: 'Processing failed' });
      }
    });

    // Call webhook - call completed
    this.app.post('/webhook/call', async (req, res) => {
      try {
        const { event, call } = req.body;
        
        log(`Call webhook received: ${event} for call ${call?.id}`, 'debug');

        // Store event
        this.storage.saveSnapshot('webhook_call', {
          event,
          call,
          receivedAt: new Date().toISOString()
        });

        // Process based on event type
        switch (event) {
          case 'call.completed':
            await this.handleCallCompleted(call);
            break;
          case 'call.missed':
            await this.handleCallMissed(call);
            break;
          case 'call.voicemail':
            await this.handleVoicemail(call);
            break;
          default:
            log(`Unknown call event: ${event}`, 'warn');
        }

        res.status(200).json({ received: true, processed: true });
      } catch (error) {
        log(`Call webhook error: ${error.message}`, 'error');
        res.status(500).json({ error: 'Processing failed' });
      }
    });

    // Appointment webhook - appointment changes
    this.app.post('/webhook/appointment', async (req, res) => {
      try {
        const { event, appointment } = req.body;
        
        log(`Appointment webhook received: ${event} for appointment ${appointment?.id}`, 'debug');

        // Store event
        this.storage.saveSnapshot('webhook_appointment', {
          event,
          appointment,
          receivedAt: new Date().toISOString()
        });

        // Process based on event type
        switch (event) {
          case 'appointment.created':
            await this.handleAppointmentCreated(appointment);
            break;
          case 'appointment.completed':
            await this.handleAppointmentCompleted(appointment);
            break;
          case 'appointment.noshow':
            await this.handleNoShow(appointment);
            break;
          case 'appointment.cancelled':
            await this.handleAppointmentCancelled(appointment);
            break;
          default:
            log(`Unknown appointment event: ${event}`, 'warn');
        }

        res.status(200).json({ received: true, processed: true });
      } catch (error) {
        log(`Appointment webhook error: ${error.message}`, 'error');
        res.status(500).json({ error: 'Processing failed' });
      }
    });

    // Stage change webhook - pipeline movement
    this.app.post('/webhook/stage-change', async (req, res) => {
      try {
        const { event, stageChange } = req.body;
        
        log(`Stage change webhook received: ${event} for lead ${stageChange?.leadId}`, 'debug');

        // Store event
        this.storage.saveSnapshot('webhook_stage', {
          event,
          stageChange,
          receivedAt: new Date().toISOString()
        });

        // Process based on event type
        switch (event) {
          case 'stage.changed':
            await this.handleStageChange(stageChange);
            break;
          case 'stage.signed':
            await this.handleDealSigned(stageChange);
            break;
          case 'stage.pending':
            await this.handleDealPending(stageChange);
            break;
          case 'stage.closed':
            await this.handleDealClosed(stageChange);
            break;
          default:
            log(`Unknown stage event: ${event}`, 'warn');
        }

        res.status(200).json({ received: true, processed: true });
      } catch (error) {
        log(`Stage change webhook error: ${error.message}`, 'error');
        res.status(500).json({ error: 'Processing failed' });
      }
    });

    // 404 handler
    this.app.use((req, res) => {
      res.status(404).json({ error: 'Not found' });
    });

    // Error handler
    this.app.use((err, req, res, next) => {
      log(`Server error: ${err.message}`, 'error');
      res.status(500).json({ error: 'Internal server error' });
    });
  }

  /**
   * Handle new lead event
   */
  async handleNewLead(lead) {
    // Check if lead needs immediate attention
    if (lead.source === 'Paid' || lead.source === 'Zillow' || lead.source === 'Realtor.com') {
      await this.alertRouter.routeAlert({
        id: `new-paid-lead-${lead.id}`,
        severity: 'info',
        category: 'leads',
        title: `New ${lead.source} Lead`,
        message: `${lead.name} from ${lead.source} - ${lead.priceRange || 'No budget specified'}`,
        data: { lead },
        timestamp: new Date().toISOString(),
        action: 'Assign to ISA immediately'
      });
    }

    // Critical alert for high-value leads
    if (lead.priceRange && parseInt(lead.priceRange.replace(/[^0-9]/g, '')) > 1000000) {
      await this.alertRouter.routeAlert({
        id: `high-value-lead-${lead.id}`,
        severity: 'critical',
        category: 'leads',
        title: 'High-Value Lead Alert',
        message: `${lead.name} - Budget: ${lead.priceRange}`,
        data: { lead },
        timestamp: new Date().toISOString(),
        action: 'VIP handling required'
      });
    }
  }

  /**
   * Handle lead update
   */
  async handleLeadUpdate(lead) {
    // Check for duplicate leads
    if (lead.duplicateOf) {
      await this.alertRouter.routeAlert({
        id: `duplicate-lead-${lead.id}`,
        severity: 'warning',
        category: 'leads',
        title: 'Duplicate Lead Detected',
        message: `${lead.name} marked as duplicate of ${lead.duplicateOf}`,
        data: { lead },
        timestamp: new Date().toISOString(),
        action: 'Merge or delete duplicate'
      });
    }
  }

  /**
   * Handle lead assignment
   */
  async handleLeadAssigned(lead) {
    await this.alertRouter.routeAlert({
      id: `lead-assigned-${lead.id}`,
      severity: 'info',
      category: 'leads',
      title: 'Lead Assigned',
      message: `${lead.name} assigned to ${lead.assignee?.name || 'Unassigned'}`,
      data: { lead },
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Handle call completed
   */
  async handleCallCompleted(call) {
    // Alert on very short calls (likely hangup)
    if (call.duration && call.duration < 30) {
      await this.alertRouter.routeAlert({
        id: `short-call-${call.id}`,
        severity: 'info',
        category: 'calls',
        title: 'Very Short Call',
        message: `Call to ${call.lead?.name} lasted only ${call.duration}s`,
        data: { call },
        timestamp: new Date().toISOString(),
        action: 'Follow up with text'
      });
    }

    // Alert on successful contact with appointment
    if (call.outcome === 'Appointment Set') {
      await this.alertRouter.routeAlert({
        id: `appt-set-${call.id}`,
        severity: 'info',
        category: 'appointments',
        title: 'Appointment Set via Call',
        message: `${call.lead?.name} - ${call.user?.name}`,
        data: { call },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Handle missed call
   */
  async handleCallMissed(call) {
    await this.alertRouter.routeAlert({
      id: `missed-call-${call.id}`,
      severity: 'warning',
      category: 'calls',
      title: 'Missed Call',
      message: `Missed call from ${call.lead?.name || call.from}`,
      data: { call },
      timestamp: new Date().toISOString(),
      action: 'Call back within 15 minutes'
    });
  }

  /**
   * Handle voicemail
   */
  async handleVoicemail(call) {
    await this.alertRouter.routeAlert({
      id: `voicemail-${call.id}`,
      severity: 'info',
      category: 'calls',
      title: 'Voicemail Left',
      message: `Voicemail from/to ${call.lead?.name || call.from}`,
      data: { call },
      timestamp: new Date().toISOString(),
      action: 'Follow up with call'
    });
  }

  /**
   * Handle appointment created
   */
  async handleAppointmentCreated(appointment) {
    // Check for same-day appointments
    const apptDate = new Date(appointment.date);
    const today = new Date();
    if (apptDate.toDateString() === today.toDateString()) {
      await this.alertRouter.routeAlert({
        id: `same-day-appt-${appointment.id}`,
        severity: 'critical',
        category: 'appointments',
        title: 'Same-Day Appointment',
        message: `${appointment.lead?.name} at ${appointment.time}`,
        data: { appointment },
        timestamp: new Date().toISOString(),
        action: 'Confirm with lead immediately'
      });
    }
  }

  /**
   * Handle appointment completed
   */
  async handleAppointmentCompleted(appointment) {
    await this.alertRouter.routeAlert({
      id: `appt-completed-${appointment.id}`,
      severity: 'info',
      category: 'appointments',
      title: 'Appointment Completed',
      message: `${appointment.lead?.name} - ${appointment.outcome || 'No outcome recorded'}`,
      data: { appointment },
      timestamp: new Date().toISOString(),
      action: 'Update CRM with outcome'
    });
  }

  /**
   * Handle no-show
   */
  async handleNoShow(appointment) {
    await this.alertRouter.routeAlert({
      id: `noshow-${appointment.id}`,
      severity: 'warning',
      category: 'appointments',
      title: 'Appointment No-Show',
      message: `${appointment.lead?.name} did not attend`,
      data: { appointment },
      timestamp: new Date().toISOString(),
      action: 'Reschedule appointment'
    });
  }

  /**
   * Handle appointment cancelled
   */
  async handleAppointmentCancelled(appointment) {
    await this.alertRouter.routeAlert({
      id: `appt-cancelled-${appointment.id}`,
      severity: 'warning',
      category: 'appointments',
      title: 'Appointment Cancelled',
      message: `${appointment.lead?.name} cancelled`,
      data: { appointment },
      timestamp: new Date().toISOString(),
      action: 'Attempt to reschedule'
    });
  }

  /**
   * Handle stage change
   */
  async handleStageChange(stageChange) {
    // Detect backward movement
    const backwardStages = ['Lost', 'Disqualified', 'Cancelled'];
    if (backwardStages.includes(stageChange.newStage)) {
      await this.alertRouter.routeAlert({
        id: `stage-backward-${stageChange.leadId}`,
        severity: 'warning',
        category: 'pipeline',
        title: 'Lead Moved Backward',
        message: `${stageChange.lead?.name} → ${stageChange.newStage}`,
        data: { stageChange },
        timestamp: new Date().toISOString(),
        action: 'Review and re-engage'
      });
    }
  }

  /**
   * Handle deal signed
   */
  async handleDealSigned(stageChange) {
    await this.alertRouter.routeAlert({
      id: `deal-signed-${stageChange.leadId}`,
      severity: 'info',
      category: 'pipeline',
      title: 'Deal Signed!',
      message: `${stageChange.lead?.name} - ${stageChange.price || 'Price N/A'}`,
      data: { stageChange },
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Handle deal pending
   */
  async handleDealPending(stageChange) {
    await this.alertRouter.routeAlert({
      id: `deal-pending-${stageChange.leadId}`,
      severity: 'info',
      category: 'pipeline',
      title: 'Deal Pending',
      message: `${stageChange.lead?.name} - ${stageChange.property?.address || 'Address N/A'}`,
      data: { stageChange },
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Handle deal closed
   */
  async handleDealClosed(stageChange) {
    await this.alertRouter.routeAlert({
      id: `deal-closed-${stageChange.leadId}`,
      severity: 'info',
      category: 'pipeline',
      title: 'Deal Closed!',
      message: `${stageChange.lead?.name} - ${stageChange.price || 'Price N/A'}`,
      data: { stageChange },
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Start the server
   */
  start() {
    return new Promise((resolve) => {
      this.server = this.app.listen(this.port, () => {
        log(`Webhook server listening on port ${this.port}`, 'info');
        resolve(this.server);
      });
    });
  }

  /**
   * Stop the server
   */
  stop() {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          log('Webhook server stopped', 'info');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }
}

module.exports = WebhookServer;

// Run if called directly
if (require.main === module) {
  const server = new WebhookServer();
  server.start().catch(err => {
    console.error('Failed to start webhook server:', err);
    process.exit(1);
  });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    await server.stop();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    await server.stop();
    process.exit(0);
  });
}
