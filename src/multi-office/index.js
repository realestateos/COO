/**
 * Multi-Office Support
 * Office-specific dashboards, roll-up reporting, cross-office comparisons
 */

const LoftyAPI = require('../api/lofty');
const InsideSalesKPI = require('../kpi/inside-sales');
const ConversionKPI = require('../kpi/conversion');
const Storage = require('../utils/storage');
const { log, formatCurrency } = require('../utils/calculations');

class MultiOfficeSupport {
  constructor() {
    this.api = new LoftyAPI();
    this.isaKPI = new InsideSalesKPI(this.api);
    this.conversionKPI = new ConversionKPI(this.api);
    this.storage = new Storage();
    
    // Office configurations
    this.offices = this.loadOfficeConfig();
  }

  /**
   * Load office configuration from environment or config
   */
  loadOfficeConfig() {
    // Could be loaded from database or config file
    const defaultOffices = [
      { id: 'main', name: 'Main Office', location: 'Phoenix', timezone: 'America/Phoenix' },
      { id: 'scottsdale', name: 'Scottsdale Office', location: 'Scottsdale', timezone: 'America/Phoenix' },
      { id: 'tempe', name: 'Tempe Office', location: 'Tempe', timezone: 'America/Phoenix' }
    ];

    // Parse from environment variable if set
    if (process.env.OFFICES) {
      try {
        return JSON.parse(process.env.OFFICES);
      } catch (e) {
        log('Failed to parse OFFICES config, using defaults', 'warn');
      }
    }

    return defaultOffices;
  }

  /**
   * Get office-specific dashboard data
   */
  async getOfficeDashboard(officeId, startDate, endDate) {
    try {
      const office = this.offices.find(o => o.id === officeId);
      if (!office) {
        throw new Error(`Office not found: ${officeId}`);
      }

      // In a real implementation, you'd filter by office
      // For now, we'll simulate office-specific data
      const [isaMetrics, pipeline, funnel] = await Promise.all([
        this.isaKPI.getISAPerformance(startDate, endDate),
        this.conversionKPI.getPendingPipeline(),
        this.conversionKPI.getPipelineMetrics(startDate, endDate)
      ]);

      // Get office-specific team members
      const teamMembers = await this.getOfficeTeamMembers(officeId);

      const dashboard = {
        office: {
          id: office.id,
          name: office.name,
          location: office.location
        },
        period: { startDate, endDate },
        summary: {
          calls: isaMetrics.calls.total,
          appointments: isaMetrics.appointments.set,
          closedDeals: funnel.funnel.closed.count,
          revenue: funnel.byAgent.reduce((sum, a) => sum + (a.volume || 0), 0),
          pipelineValue: parseInt(pipeline.totalValue)
        },
        team: teamMembers.map(member => ({
          id: member.id,
          name: member.name,
          role: member.role,
          performance: this.getMemberPerformance(member.id, isaMetrics)
        })),
        kpi: {
          calls: isaMetrics.calls,
          appointments: isaMetrics.appointments,
          contacts: isaMetrics.contacts,
          performance: isaMetrics.performance
        }
      };

      return dashboard;
    } catch (error) {
      log(`Failed to get office dashboard: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get team members for an office
   */
  async getOfficeTeamMembers(officeId) {
    const allMembers = await this.api.getTeamMembers();
    
    // In production, you'd filter by office
    // For simulation, distribute members across offices
    const hash = (str) => str.split('').reduce((a, b) => a + b.charCodeAt(0), 0);
    
    return allMembers.filter(member => {
      const memberHash = hash(member.id) % this.offices.length;
      return this.offices[memberHash].id === officeId;
    });
  }

  /**
   * Get member performance (placeholder)
   */
  getMemberPerformance(memberId, metrics) {
    // In production, this would filter metrics by member
    return {
      calls: Math.floor(metrics.calls.total * 0.3),
      appointments: Math.floor(metrics.appointments.set * 0.3),
      score: 75
    };
  }

  /**
   * Generate roll-up report across all offices
   */
  async generateRollUpReport(startDate, endDate) {
    try {
      const officeReports = await Promise.all(
        this.offices.map(office => 
          this.getOfficeDashboard(office.id, startDate, endDate)
        )
      );

      const rollup = {
        generatedAt: new Date().toISOString(),
        period: { startDate, endDate },
        offices: officeReports,
        totals: {
          calls: officeReports.reduce((sum, r) => sum + r.summary.calls, 0),
          appointments: officeReports.reduce((sum, r) => sum + r.summary.appointments, 0),
          closedDeals: officeReports.reduce((sum, r) => sum + r.summary.closedDeals, 0),
          revenue: officeReports.reduce((sum, r) => sum + r.summary.revenue, 0),
          pipelineValue: officeReports.reduce((sum, r) => sum + r.summary.pipelineValue, 0)
        },
        averages: {
          callsPerOffice: Math.round(officeReports.reduce((sum, r) => sum + r.summary.calls, 0) / this.offices.length),
          revenuePerOffice: Math.round(officeReports.reduce((sum, r) => sum + r.summary.revenue, 0) / this.offices.length)
        }
      };

      this.storage.saveSnapshot('rollup_report', rollup);

      return rollup;
    } catch (error) {
      log(`Failed to generate roll-up report: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Compare offices
   */
  async compareOffices(metric = 'calls', startDate, endDate) {
    try {
      const dashboards = await Promise.all(
        this.offices.map(office => 
          this.getOfficeDashboard(office.id, startDate, endDate)
        )
      );

      const comparison = dashboards.map(d => ({
        office: d.office,
        value: d.summary[metric] || 0,
        teamSize: d.team.length
      })).sort((a, b) => b.value - a.value);

      // Calculate rankings
      comparison.forEach((item, index) => {
        item.rank = index + 1;
        item.vsTop = index === 0 ? 0 : ((comparison[0].value - item.value) / comparison[0].value * 100).toFixed(1);
      });

      return {
        metric,
        period: { startDate, endDate },
        comparison,
        topPerformer: comparison[0]?.office.name,
        spread: comparison.length > 1 ? comparison[0].value - comparison[comparison.length - 1].value : 0
      };
    } catch (error) {
      log(`Failed to compare offices: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get office rankings
   */
  async getOfficeRankings(startDate, endDate) {
    try {
      const metrics = ['calls', 'appointments', 'closedDeals', 'revenue'];
      const rankings = {};

      for (const metric of metrics) {
        rankings[metric] = await this.compareOffices(metric, startDate, endDate);
      }

      // Calculate overall score
      const overall = this.offices.map(office => {
        let totalRank = 0;
        let count = 0;

        Object.values(rankings).forEach(r => {
          const officeRank = r.comparison.find(c => c.office.id === office.id);
          if (officeRank) {
            totalRank += officeRank.rank;
            count++;
          }
        });

        return {
          office,
          avgRank: count > 0 ? (totalRank / count).toFixed(1) : 0,
          overallScore: count > 0 ? Math.round((1 - (totalRank / count) / this.offices.length) * 100) : 0
        };
      }).sort((a, b) => a.avgRank - b.avgRank);

      return {
        period: { startDate, endDate },
        byMetric: rankings,
        overall
      };
    } catch (error) {
      log(`Failed to get office rankings: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Transfer lead between offices
   */
  async transferLead(leadId, fromOfficeId, toOfficeId, reason = '') {
    try {
      // In production, this would update the lead in the CRM
      const transfer = {
        leadId,
        fromOffice: this.offices.find(o => o.id === fromOfficeId)?.name || fromOfficeId,
        toOffice: this.offices.find(o => o.id === toOfficeId)?.name || toOfficeId,
        transferredAt: new Date().toISOString(),
        reason,
        status: 'pending'
      };

      this.storage.saveSnapshot('lead_transfers', transfer);

      log(`Lead ${leadId} transfer from ${fromOfficeId} to ${toOfficeId} initiated`, 'info');

      return transfer;
    } catch (error) {
      log(`Failed to transfer lead: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get office benchmarks
   */
  getOfficeBenchmarks() {
    return {
      targets: {
        callsPerISA: 100,
        appointmentsPerISA: 3,
        dealsPerAgent: 2,
        revenuePerAgent: 500000
      },
      topOfficeMetrics: {
        // Would be populated from historical data
        bestCallRate: 120,
        bestAppointmentRate: 5,
        bestCloseRate: 85
      }
    };
  }

  /**
   * Format roll-up report as text
   */
  formatRollUpAsText(report) {
    const lines = [
      '🏢 MULTI-OFFICE ROLL-UP REPORT',
      `Period: ${report.period.startDate} to ${report.period.endDate}`,
      '',
      'COMPANY TOTALS:',
      `  Calls: ${report.totals.calls.toLocaleString()}`,
      `  Appointments: ${report.totals.appointments}`,
      `  Closed Deals: ${report.totals.closedDeals}`,
      `  Revenue: ${formatCurrency(report.totals.revenue)}`,
      `  Pipeline: ${formatCurrency(report.totals.pipelineValue)}`,
      '',
      'BY OFFICE:'
    ];

    report.offices.forEach(office => {
      lines.push(`\n  ${office.office.name}:`);
      lines.push(`    Calls: ${office.summary.calls}`);
      lines.push(`    Appointments: ${office.summary.appointments}`);
      lines.push(`    Team Size: ${office.team.length}`);
    });

    return lines.join('\n');
  }

  /**
   * Add new office
   */
  addOffice(officeConfig) {
    const newOffice = {
      id: officeConfig.id || `office-${Date.now()}`,
      name: officeConfig.name,
      location: officeConfig.location,
      timezone: officeConfig.timezone || 'America/Phoenix',
      ...officeConfig
    };

    this.offices.push(newOffice);
    log(`New office added: ${newOffice.name}`, 'info');

    return newOffice;
  }

  /**
   * Remove office
   */
  removeOffice(officeId) {
    const index = this.offices.findIndex(o => o.id === officeId);
    if (index === -1) {
      throw new Error(`Office not found: ${officeId}`);
    }

    const removed = this.offices.splice(index, 1)[0];
    log(`Office removed: ${removed.name}`, 'info');

    return removed;
  }
}

module.exports = MultiOfficeSupport;

// Run if called directly
if (require.main === module) {
  const multiOffice = new MultiOfficeSupport();
  
  const endDate = new Date().toISOString().split('T')[0];
  const startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  
  multiOffice.generateRollUpReport(startDate, endDate)
    .then(report => {
      console.log(multiOffice.formatRollUpAsText(report));
    })
    .catch(err => {
      console.error('Roll-up failed:', err);
      process.exit(1);
    });
}
