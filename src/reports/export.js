/**
 * Excel Export Module
 * Export weekly reports as formatted .xlsx files
 */

const fs = require('fs');
const path = require('path');
const LoftyAPI = require('../api/lofty');
const InsideSalesKPI = require('../kpi/inside-sales');
const ConversionKPI = require('../kpi/conversion');
const MarketingKPI = require('../kpi/marketing');
const { log, formatCurrency, formatNumber } = require('../utils/calculations');

class ExcelExport {
  constructor() {
    this.api = new LoftyAPI();
    this.isaKPI = new InsideSalesKPI(this.api);
    this.conversionKPI = new ConversionKPI(this.api);
    this.marketingKPI = new MarketingKPI(this.api);
    
    // Dynamically load xlsx when needed
    this.xlsx = null;
  }

  /**
   * Lazy load xlsx library
   */
  async loadXLSX() {
    if (!this.xlsx) {
      this.xlsx = await import('xlsx');
    }
    return this.xlsx;
  }

  /**
   * Export weekly report to Excel
   */
  async exportWeeklyReport(startDate, endDate, outputPath = null) {
    try {
      const XLSX = await this.loadXLSX();
      
      // Create workbook
      const workbook = XLSX.utils.book_new();
      workbook.Props = {
        Title: `COO Weekly Report ${startDate} to ${endDate}`,
        Subject: 'Real Estate KPI Report',
        Author: 'COO System',
        CreatedDate: new Date()
      };

      // Generate all sheets
      const summarySheet = await this.generateSummarySheet(startDate, endDate);
      const isaSheet = await this.generateISASheet(startDate, endDate);
      const sourcesSheet = await this.generateSourcesSheet(startDate, endDate);
      const pipelineSheet = await this.generatePipelineSheet(startDate, endDate);
      const trendsSheet = await this.generateTrendsSheet(startDate, endDate);

      // Add sheets to workbook
      XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary');
      XLSX.utils.book_append_sheet(workbook, isaSheet, 'ISA Performance');
      XLSX.utils.book_append_sheet(workbook, sourcesSheet, 'Lead Sources');
      XLSX.utils.book_append_sheet(workbook, pipelineSheet, 'Pipeline');
      XLSX.utils.book_append_sheet(workbook, trendsSheet, 'Trends');

      // Generate filename
      const filename = outputPath || `./reports/COO-Weekly-${startDate}-to-${endDate}.xlsx`;
      
      // Ensure directory exists
      const dir = path.dirname(filename);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      // Write file
      XLSX.writeFile(workbook, filename);
      
      log(`Weekly report exported: ${filename}`, 'info');
      
      return {
        success: true,
        filename,
        sheets: ['Summary', 'ISA Performance', 'Lead Sources', 'Pipeline', 'Trends']
      };
    } catch (error) {
      log(`Excel export failed: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Generate Summary sheet
   */
  async generateSummarySheet(startDate, endDate) {
    const XLSX = await this.loadXLSX();

    // Fetch data
    const [isaMetrics, pipeline, funnel] = await Promise.all([
      this.isaKPI.getISAPerformance(startDate, endDate),
      this.conversionKPI.getPendingPipeline(),
      this.conversionKPI.getPipelineMetrics(startDate, endDate)
    ]);

    const data = [
      ['REAL ESTATE COO - WEEKLY EXECUTIVE SUMMARY'],
      [`Report Period: ${startDate} to ${endDate}`],
      [`Generated: ${new Date().toLocaleString()}`],
      [],
      ['METRIC', 'VALUE', 'TARGET', 'STATUS'],
      ['Calls Made', isaMetrics.calls.total, isaMetrics.calls.target, isaMetrics.performance.callTargetMet ? '✓' : '✗'],
      ['Talk Time (hrs)', isaMetrics.calls.talkTimeHours, 6 * isaMetrics.period.days, isaMetrics.performance.talkTimeTargetMet ? '✓' : '✗'],
      ['Contacts Made', isaMetrics.contacts.total, isaMetrics.contacts.target, isaMetrics.performance.contactTargetMet ? '✓' : '✗'],
      ['Contact Rate', `${isaMetrics.contacts.rate}%`, '20%', parseFloat(isaMetrics.contacts.rate) >= 20 ? '✓' : '✗'],
      ['Appointments Set', isaMetrics.appointments.set, isaMetrics.appointments.target, isaMetrics.performance.appointmentTargetMet ? '✓' : '✗'],
      ['Show Rate', `${isaMetrics.appointments.showRate}%`, '70%', parseFloat(isaMetrics.appointments.showRate) >= 70 ? '✓' : '✗'],
      ['Conversion Rate', `${isaMetrics.appointments.conversionRate}%`, '50%', isaMetrics.performance.conversionTargetMet ? '✓' : '✗'],
      [],
      ['PIPELINE OVERVIEW'],
      ['Pending Deals', pipeline.totalPending, '', ''],
      ['Pipeline Value', formatCurrency(pipeline.totalValue), '', ''],
      ['Average Deal Size', formatCurrency(pipeline.avgDealSize), '', ''],
      [],
      ['CONVERSION FUNNEL'],
      ['Stage', 'Count', 'Conversion Rate', 'Target'],
      ['Leads', funnel.funnel.lead.count, '100%', ''],
      ['Contacted', funnel.funnel.contact.count, `${funnel.funnel.contact.conversion}%`, '25%'],
      ['Appointments Set', funnel.funnel.appointmentSet.count, `${funnel.funnel.appointmentSet.conversion}%`, '50%'],
      ['Appointments Held', funnel.funnel.appointmentHeld.count, `${funnel.funnel.appointmentHeld.conversion}%`, '70%'],
      ['Signed', funnel.funnel.signed.count, `${funnel.funnel.signed.conversion}%`, '40%'],
      ['Pending', funnel.funnel.pending.count, `${funnel.funnel.pending.conversion}%`, '80%'],
      ['Closed', funnel.funnel.closed.count, `${funnel.funnel.closed.conversion}%`, '95%']
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    
    // Set column widths
    worksheet['!cols'] = [
      { wch: 25 },
      { wch: 15 },
      { wch: 15 },
      { wch: 10 }
    ];

    return worksheet;
  }

  /**
   * Generate ISA Performance sheet
   */
  async generateISASheet(startDate, endDate) {
    const XLSX = await this.loadXLSX();

    // Get ISA scoreboard
    const scoreboard = await this.isaKPI.getISAScoreboard(startDate, endDate);

    const data = [
      ['ISA PERFORMANCE RANKING'],
      [`Period: ${startDate} to ${endDate}`],
      [],
      ['Rank', 'Name', 'Score', 'Calls', 'Talk Hrs', 'Contacts', 'Contact Rate', 'Appts Set', 'Show Rate', 'Conversion']
    ];

    scoreboard.forEach((isa, index) => {
      const m = isa.metrics;
      data.push([
        index + 1,
        isa.name,
        isa.score,
        m.calls.total,
        m.calls.talkTimeHours,
        m.contacts.total,
        `${m.contacts.rate}%`,
        m.appointments.set,
        `${m.appointments.showRate}%`,
        `${m.appointments.conversionRate}%`
      ]);
    });

    // Add summary statistics
    if (scoreboard.length > 0) {
      data.push([]);
      data.push(['TEAM AVERAGES']);
      
      const avgScore = Math.round(scoreboard.reduce((sum, s) => sum + s.score, 0) / scoreboard.length);
      const totalCalls = scoreboard.reduce((sum, s) => sum + s.metrics.calls.total, 0);
      const totalAppts = scoreboard.reduce((sum, s) => sum + s.metrics.appointments.set, 0);
      
      data.push(['Average Score', avgScore]);
      data.push(['Total Calls', totalCalls]);
      data.push(['Total Appointments', totalAppts]);
    }

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    
    worksheet['!cols'] = [
      { wch: 6 },
      { wch: 20 },
      { wch: 8 },
      { wch: 8 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 11 },
      { wch: 10 },
      { wch: 12 }
    ];

    return worksheet;
  }

  /**
   * Generate Lead Sources sheet
   */
  async generateSourcesSheet(startDate, endDate) {
    const XLSX = await this.loadXLSX();

    const funnel = await this.conversionKPI.getPipelineMetrics(startDate, endDate);
    const sources = funnel.bySource || [];

    const data = [
      ['LEAD SOURCE ANALYSIS'],
      [`Period: ${startDate} to ${endDate}`],
      [],
      ['Source', 'Leads', 'Appointments', 'Appt Rate', 'Closed', 'Close Rate', 'Volume', 'Avg Deal']
    ];

    sources.forEach(source => {
      data.push([
        source.source,
        source.leads,
        source.appointments,
        `${source.appointmentRate}%`,
        source.closed,
        `${source.closeRate}%`,
        formatCurrency(source.volume),
        formatCurrency(source.avgDealSize)
      ]);
    });

    // Add totals
    const totalLeads = sources.reduce((sum, s) => sum + s.leads, 0);
    const totalVolume = sources.reduce((sum, s) => sum + s.volume, 0);
    const totalClosed = sources.reduce((sum, s) => sum + s.closed, 0);

    data.push([]);
    data.push(['TOTALS', totalLeads, '', '', totalClosed, '', formatCurrency(totalVolume), '']);

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    
    worksheet['!cols'] = [
      { wch: 20 },
      { wch: 10 },
      { wch: 12 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 15 },
      { wch: 12 }
    ];

    return worksheet;
  }

  /**
   * Generate Pipeline sheet
   */
  async generatePipelineSheet(startDate, endDate) {
    const XLSX = await this.loadXLSX();

    const pipeline = await this.conversionKPI.getPendingPipeline();
    const dealsAtRisk = await this.conversionKPI.getDealsAtRisk(7);

    const data = [
      ['CURRENT PIPELINE'],
      [`As of: ${new Date().toLocaleDateString()}`],
      [],
      ['SUMMARY'],
      ['Total Pending Deals', pipeline.totalPending],
      ['Total Pipeline Value', formatCurrency(pipeline.totalValue)],
      ['Average Deal Size', formatCurrency(pipeline.avgDealSize)],
      [],
      ['BY CLOSING MONTH'],
      ['Month', 'Deal Count', 'Value']
    ];

    pipeline.byMonth.forEach(month => {
      data.push([month.month, month.count, formatCurrency(month.value)]);
    });

    data.push([]);
    data.push(['DEALS AT RISK (7+ days no activity)']);
    data.push(['Address', 'Agent', 'Price', 'Days Stalled']);

    dealsAtRisk.slice(0, 20).forEach(deal => {
      data.push([
        deal.address,
        deal.agent,
        formatCurrency(deal.price),
        deal.daysSinceActivity
      ]);
    });

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    
    worksheet['!cols'] = [
      { wch: 30 },
      { wch: 20 },
      { wch: 15 },
      { wch: 15 }
    ];

    return worksheet;
  }

  /**
   * Generate Trends sheet
   */
  async generateTrendsSheet(startDate, endDate) {
    const XLSX = await this.loadXLSX();
    const Storage = require('../utils/storage');
    const storage = new Storage();

    // Get historical snapshots
    const days = Math.ceil((new Date(endDate) - new Date(startDate)) / (1000 * 60 * 60 * 24));
    const snapshots = storage.getSnapshots('kpi_inside_sales', days);

    const data = [
      ['PERFORMANCE TRENDS'],
      [`Period: ${startDate} to ${endDate}`],
      [],
      ['Date', 'Calls', 'Contacts', 'Appointments', 'Show Rate', 'Score']
    ];

    snapshots.forEach(snapshot => {
      const d = snapshot.data;
      data.push([
        new Date(snapshot.timestamp).toLocaleDateString(),
        d.calls?.total || 0,
        d.contacts?.total || 0,
        d.appointments?.set || 0,
        `${d.appointments?.showRate || 0}%`,
        d.performance ? this.calculateDayScore(d) : 0
      ]);
    });

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    
    worksheet['!cols'] = [
      { wch: 15 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 10 },
      { wch: 8 }
    ];

    return worksheet;
  }

  /**
   * Calculate daily score for trends
   */
  calculateDayScore(metrics) {
    let score = 0;
    const calls = metrics.calls?.total || 0;
    const appts = metrics.appointments?.set || 0;
    const showRate = parseFloat(metrics.appointments?.showRate || 0);
    
    score += Math.min(calls / 100, 1) * 30;
    score += Math.min(appts / 3, 1) * 40;
    score += Math.min(showRate / 70, 1) * 30;
    
    return Math.round(score);
  }

  /**
   * Export custom report
   */
  async exportCustomReport(config, outputPath) {
    const XLSX = await this.loadXLSX();
    
    const workbook = XLSX.utils.book_new();
    
    // Generate only selected sheets
    if (config.sheets.includes('summary')) {
      const sheet = await this.generateSummarySheet(config.startDate, config.endDate);
      XLSX.utils.book_append_sheet(workbook, sheet, 'Summary');
    }
    
    if (config.sheets.includes('isa')) {
      const sheet = await this.generateISASheet(config.startDate, config.endDate);
      XLSX.utils.book_append_sheet(workbook, sheet, 'ISA Performance');
    }
    
    if (config.sheets.includes('sources')) {
      const sheet = await this.generateSourcesSheet(config.startDate, config.endDate);
      XLSX.utils.book_append_sheet(workbook, sheet, 'Lead Sources');
    }
    
    if (config.sheets.includes('pipeline')) {
      const sheet = await this.generatePipelineSheet(config.startDate, config.endDate);
      XLSX.utils.book_append_sheet(workbook, sheet, 'Pipeline');
    }

    XLSX.writeFile(workbook, outputPath);
    
    return {
      success: true,
      filename: outputPath,
      sheets: config.sheets
    };
  }
}

module.exports = ExcelExport;

// Run if called directly
if (require.main === module) {
  const exporter = new ExcelExport();
  
  // Default to last week
  const endDate = new Date().toISOString().split('T')[0];
  const startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  
  exporter.exportWeeklyReport(startDate, endDate)
    .then(result => {
      console.log('Export complete:', result);
    })
    .catch(err => {
      console.error('Export failed:', err);
      process.exit(1);
    });
}
