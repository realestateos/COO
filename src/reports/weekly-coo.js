/**
 * Weekly COO Report Generator
 * Comprehensive weekly executive report
 */

const LoftyAPI = require('../api/lofty');
const InsideSalesKPI = require('../kpi/inside-sales');
const ConversionKPI = require('../kpi/conversion');
const MarketingKPI = require('../kpi/marketing');
const RecruitingKPI = require('../kpi/recruiting');
const FinanceKPI = require('../kpi/finance');
const EngagementKPI = require('../kpi/engagement');

class WeeklyCOOReport {
  constructor() {
    this.api = new LoftyAPI();
    this.isaKPI = new InsideSalesKPI(this.api);
    this.conversionKPI = new ConversionKPI(this.api);
    this.marketingKPI = new MarketingKPI(this.api);
    this.recruitingKPI = new RecruitingKPI(this.api);
    this.financeKPI = new FinanceKPI(this.api);
    this.engagementKPI = new EngagementKPI(this.api);
  }

  /**
   * Generate weekly report
   */
  async generate(endDate = new Date()) {
    const end = new Date(endDate);
    const start = new Date(end);
    start.setDate(start.getDate() - 7);

    const startStr = start.toISOString().split('T')[0];
    const endStr = end.toISOString().split('T')[0];

    // Previous period for YoY comparison
    const prevEnd = new Date(start);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - 7);

    const [
      isaPerformance,
      isaScoreboard,
      pipeline,
      marketing,
      recruiting,
      finance,
      engagement
    ] = await Promise.all([
      this.isaKPI.getISAPerformance(startStr, endStr),
      this.isaKPI.getISAScoreboard(startStr, endStr),
      this.conversionKPI.getPipelineMetrics(startStr, endStr),
      this.marketingKPI.getMarketingMetrics(startStr, endStr),
      this.recruitingKPI.getRecruitingMetrics(startStr, endStr),
      this.financeKPI.getFinancialMetrics(startStr, endStr),
      this.engagementKPI.getEngagementMetrics(startStr, endStr)
    ]);

    // Get trend comparison
    const leadTrend = await this.marketingKPI.getTrendComparison(startStr, endStr);

    return {
      period: { start: startStr, end: endStr },
      executiveSummary: this.generateExecutiveSummary(isaPerformance, pipeline, finance, leadTrend),
      isa: {
        performance: isaPerformance,
        scoreboard: isaScoreboard
      },
      pipeline,
      marketing: { ...marketing, trend: leadTrend },
      recruiting,
      finance,
      engagement
    };
  }

  /**
   * Generate executive summary
   */
  generateExecutiveSummary(isa, pipeline, finance, leadTrend) {
    const kpis = [];

    // ISA Performance
    const isaScore = Math.round(
      (isa.performance.callTargetMet ? 25 : 0) +
      (isa.performance.talkTimeTargetMet ? 25 : 0) +
      (isa.performance.appointmentTargetMet ? 25 : 0) +
      (isa.performance.conversionTargetMet ? 25 : 0)
    );

    kpis.push({
      category: 'Inside Sales',
      score: isaScore,
      status: isaScore >= 75 ? 'good' : isaScore >= 50 ? 'warning' : 'critical',
      highlights: [
        `${isa.calls.total} calls made`,
        `${isa.appointments.set} appointments set`,
        `${isa.appointments.conversionRate}% conversion rate`
      ]
    });

    // Pipeline Health
    const pipelineHealth = Math.round(
      (parseFloat(pipeline.funnel.appointmentHeld.conversion) / 70 * 25) +
      (parseFloat(pipeline.funnel.signed.conversion) / 40 * 25) +
      (parseFloat(pipeline.funnel.pending.conversion) / 80 * 25) +
      (parseFloat(pipeline.funnel.closed.conversion) / 95 * 25)
    );

    kpis.push({
      category: 'Pipeline',
      score: pipelineHealth,
      status: pipelineHealth >= 75 ? 'good' : pipelineHealth >= 50 ? 'warning' : 'critical',
      highlights: [
        `${pipeline.funnel.lead.count} new leads`,
        `${pipeline.funnel.closed.count} deals closed`,
        `${pipeline.funnel.overall.leadToClose}% lead-to-close rate`
      ]
    });

    // Marketing
    const marketingScore = leadTrend.isPositive ? 75 + Math.min(leadTrend.change, 25) : 75 - Math.abs(leadTrend.change);

    kpis.push({
      category: 'Marketing',
      score: Math.round(marketingScore),
      status: leadTrend.isPositive ? 'good' : 'warning',
      highlights: [
        `${leadTrend.current} leads generated`,
        `${leadTrend.change} vs last week`,
        `${pipeline.bySource[0]?.source || 'N/A'} top source`
      ]
    });

    // Finance
    const gci = parseFloat(finance.gci.total);
    const targetGCI = 50000; // Weekly target
    const financeScore = Math.round(Math.min(gci / targetGCI * 100, 100));

    kpis.push({
      category: 'Finance',
      score: financeScore,
      status: financeScore >= 75 ? 'good' : financeScore >= 50 ? 'warning' : 'critical',
      highlights: [
        `$${parseInt(gci).toLocaleString()} GCI`,
        `${finance.volume.dealCount} closings`,
        `$${parseInt(finance.volume.total).toLocaleString()} volume`
      ]
    });

    return {
      overallScore: Math.round(kpis.reduce((sum, k) => sum + k.score, 0) / kpis.length),
      kpis,
      trend: leadTrend.isPositive ? 'improving' : 'declining'
    };
  }

  /**
   * Format report as text
   */
  formatAsText(report) {
    const lines = [
      `📊 WEEKLY COO REPORT`,
      `${report.period.start} to ${report.period.end}`,
      '',
      '═══════════════════════════════════════════════════',
      ''
    ];

    // Executive Summary
    const summary = report.executiveSummary;
    lines.push(`📈 OVERALL SCORE: ${summary.overallScore}/100 (${summary.trend})`);
    lines.push('');

    for (const kpi of summary.kpis) {
      const icon = kpi.status === 'good' ? '🟢' : kpi.status === 'warning' ? '🟡' : '🔴';
      lines.push(`${icon} ${kpi.category}: ${kpi.score}/100`);
      for (const highlight of kpi.highlights) {
        lines.push(`   • ${highlight}`);
      }
      lines.push('');
    }

    lines.push('═══════════════════════════════════════════════════');
    lines.push('');

    // ISA Scoreboard
    lines.push('🏆 ISA SCOREBOARD:');
    lines.push('');
    report.isa.scoreboard.slice(0, 5).forEach((isa, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
      lines.push(`${medal} ${isa.name} — Score: ${isa.score}`);
      lines.push(`   Calls: ${isa.metrics.calls.total} | Appointments: ${isa.metrics.appointments.set} | Talk: ${isa.metrics.calls.talkTimeHours}hrs`);
    });
    lines.push('');

    // Pipeline by Source
    lines.push('📍 LEAD SOURCE PERFORMANCE:');
    lines.push('');
    for (const source of report.pipeline.bySource.slice(0, 5)) {
      lines.push(`   ${source.source}: ${source.leads} leads | ${source.closeRate}% close | $${parseInt(source.avgDealSize).toLocaleString()} avg`);
    }
    lines.push('');

    // Top Agents
    lines.push('💼 TOP PRODUCERS:');
    lines.push('');
    for (const agent of report.pipeline.byAgent.slice(0, 5)) {
      lines.push(`   ${agent.name}: ${agent.closed} closings | $${parseInt(agent.volume).toLocaleString()} | $${parseInt(agent.avgDealSize).toLocaleString()} avg`);
    }
    lines.push('');

    // Pending Pipeline
    lines.push('💰 PENDING REVENUE:');
    lines.push(`   Deals: ${report.pipeline.pendingPipeline?.totalPending || 'N/A'}`);
    lines.push(`   Value: $${parseInt(report.pipeline.pendingPipeline?.totalValue || 0).toLocaleString()}`);
    lines.push('');

    // Recruiting
    lines.push('👥 TEAM GROWTH:');
    lines.push(`   Total Agents: ${report.recruiting.agentCount.total}`);
    lines.push(`   New This Week: ${report.recruiting.newAgents}`);
    lines.push(`   Monthly Rate: ${report.recruiting.growth.monthlyRate}/month`);
    lines.push('');

    lines.push('═══════════════════════════════════════════════════');

    return lines.join('\n');
  }

  /**
   * Run the weekly report
   */
  async run() {
    try {
      console.log('Generating weekly COO report...\n');
      const report = await this.generate();
      console.log(this.formatAsText(report));
      return report;
    } catch (error) {
      console.error('Failed to generate weekly report:', error.message);
      throw error;
    }
  }
}

// Run if called directly
if (require.main === module) {
  const report = new WeeklyCOOReport();
  report.run();
}

module.exports = WeeklyCOOReport;
