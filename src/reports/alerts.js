/**
 * Real-Time Alert System
 * Monitors for critical issues and sends alerts
 */

const LoftyAPI = require('../api/lofty');
const InsideSalesKPI = require('../kpi/inside-sales');
const ConversionKPI = require('../kpi/conversion');

class AlertSystem {
  constructor() {
    this.api = new LoftyAPI();
    this.isaKPI = new InsideSalesKPI(this.api);
    this.conversionKPI = new ConversionKPI(this.api);
    this.alerts = [];
  }

  /**
   * Check all alert conditions
   */
  async checkAll() {
    this.alerts = [];

    await Promise.all([
      this.checkSLABreach(),
      this.checkISAPerformance(),
      this.checkStalledDeals(),
      this.checkPipelineHealth()
    ]);

    return this.alerts;
  }

  /**
   * Check for SLA breaches
   */
  async checkSLABreach() {
    const responseTime = await this.isaKPI.getResponseTimeMetrics(1); // Last hour

    if (!responseTime.isCompliant) {
      this.alerts.push({
        id: `sla-${Date.now()}`,
        severity: 'critical',
        category: 'sla',
        title: 'SLA Breach Detected',
        message: `${responseTime.outsideSLA} leads outside response time SLA`,
        data: responseTime,
        timestamp: new Date().toISOString(),
        action: 'Contact leads immediately'
      });
    }

    // Uncontacted leads alert
    const staleLeads = await this.isaKPI.getStaleLeads(1); // Stale for 1+ hours
    if (staleLeads.length > 0) {
      this.alerts.push({
        id: `stale-${Date.now()}`,
        severity: 'warning',
        category: 'leads',
        title: 'Stale Leads Need Attention',
        message: `${staleLeads.length} leads not contacted in over 1 hour`,
        data: { leads: staleLeads.slice(0, 5) },
        timestamp: new Date().toISOString(),
        action: 'Assign to available ISA'
      });
    }
  }

  /**
   * Check ISA performance against targets
   */
  async checkISAPerformance() {
    const today = new Date().toISOString().split('T')[0];
    const isaMetrics = await this.isaKPI.getISAPerformance(today, today);

    if (!isaMetrics.performance.callTargetMet) {
      this.alerts.push({
        id: `isa-calls-${Date.now()}`,
        severity: 'warning',
        category: 'isa',
        title: 'ISA Call Volume Low',
        message: `Only ${isaMetrics.calls.total} calls made today (target: ${isaMetrics.calls.target})`,
        data: isaMetrics.calls,
        timestamp: new Date().toISOString(),
        action: 'Coach ISAs on dial volume'
      });
    }

    if (!isaMetrics.performance.talkTimeTargetMet) {
      this.alerts.push({
        id: `isa-talk-${Date.now()}`,
        severity: 'warning',
        category: 'isa',
        title: 'ISA Talk Time Below Target',
        message: `Talk time: ${isaMetrics.calls.talkTimeDaily}hrs (target: 6hrs)`,
        data: isaMetrics.calls,
        timestamp: new Date().toISOString(),
        action: 'Review call connection rates'
      });
    }

    if (!isaMetrics.performance.appointmentTargetMet) {
      this.alerts.push({
        id: `isa-appts-${Date.now()}`,
        severity: isaMetrics.appointments.set === 0 ? 'critical' : 'warning',
        category: 'isa',
        title: 'Appointment Setting Below Target',
        message: `${isaMetrics.appointments.set} appointments set (target: ${isaMetrics.appointments.target})`,
        data: isaMetrics.appointments,
        timestamp: new Date().toISOString(),
        action: 'Review appointment-setting scripts'
      });
    }
  }

  /**
   * Check for stalled deals
   */
  async checkStalledDeals() {
    const stalledDeals = await this.conversionKPI.getDealsAtRisk(7);

    if (stalledDeals.length > 0) {
      this.alerts.push({
        id: `stalled-${Date.now()}`,
        severity: 'warning',
        category: 'deals',
        title: 'Deals At Risk',
        message: `${stalledDeals.length} deals stalled for 7+ days`,
        data: { deals: stalledDeals.slice(0, 3) },
        timestamp: new Date().toISOString(),
        action: 'Review stalled deals with agents'
      });
    }
  }

  /**
   * Check overall pipeline health
   */
  async checkPipelineHealth() {
    const pipeline = await this.conversionKPI.getPendingPipeline();

    if (pipeline.totalPending === 0) {
      this.alerts.push({
        id: `pipeline-empty-${Date.now()}`,
        severity: 'warning',
        category: 'pipeline',
        title: 'Pipeline Empty',
        message: 'No pending deals in pipeline',
        data: pipeline,
        timestamp: new Date().toISOString(),
        action: 'Focus on getting listings under contract'
      });
    }

    if (parseFloat(pipeline.totalValue) < 1000000) {
      this.alerts.push({
        id: `pipeline-low-${Date.now()}`,
        severity: 'info',
        category: 'pipeline',
        title: 'Pipeline Value Low',
        message: `Pipeline value: $${parseInt(pipeline.totalValue).toLocaleString()}`,
        data: pipeline,
        timestamp: new Date().toISOString(),
        action: 'Increase listing appointments'
      });
    }
  }

  /**
   * Format alerts as text
   */
  formatAsText(alerts) {
    if (alerts.length === 0) {
      return '✅ No alerts at this time';
    }

    const lines = ['🚨 ACTIVE ALERTS', ''];

    const critical = alerts.filter(a => a.severity === 'critical');
    const warning = alerts.filter(a => a.severity === 'warning');
    const info = alerts.filter(a => a.severity === 'info');

    if (critical.length > 0) {
      lines.push(`🔴 CRITICAL (${critical.length}):`);
      for (const alert of critical) {
        lines.push(`   ${alert.title}`);
        lines.push(`   → ${alert.message}`);
        lines.push(`   → Action: ${alert.action}`);
        lines.push('');
      }
    }

    if (warning.length > 0) {
      lines.push(`🟡 WARNING (${warning.length}):`);
      for (const alert of warning) {
        lines.push(`   ${alert.title}: ${alert.message}`);
      }
      lines.push('');
    }

    if (info.length > 0) {
      lines.push(`🔵 INFO (${info.length}):`);
      for (const alert of info) {
        lines.push(`   ${alert.title}: ${alert.message}`);
      }
    }

    return lines.join('\n');
  }

  /**
   * Run alert check
   */
  async run() {
    try {
      const alerts = await this.checkAll();
      console.log(this.formatAsText(alerts));
      return alerts;
    } catch (error) {
      console.error('Alert check failed:', error.message);
      throw error;
    }
  }
}

// Run if called directly
if (require.main === module) {
  const alerts = new AlertSystem();
  alerts.run();
}

module.exports = AlertSystem;
