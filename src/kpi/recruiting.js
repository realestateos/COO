/**
 * Recruiting KPI Module
 * Tracks agent acquisition metrics
 */

class RecruitingKPI {
  constructor(loftyAPI) {
    this.api = loftyAPI;
  }

  /**
   * Get recruiting metrics
   */
  async getRecruitingMetrics(startDate, endDate) {
    const teamMembers = await this.api.getTeamMembers();
    
    return {
      agentCount: this.getAgentCount(teamMembers),
      newAgents: this.getNewAgents(teamMembers, startDate, endDate),
      retention: this.calculateRetention(teamMembers),
      growth: this.calculateGrowth(teamMembers, startDate, endDate)
    };
  }

  /**
   * Get current agent counts
   */
  getAgentCount(teamMembers) {
    const agents = teamMembers.filter(m => m.role === 'Agent' || m.role === 'ISA');
    const isas = teamMembers.filter(m => m.role === 'ISA');
    const osas = teamMembers.filter(m => m.role === 'OSA');

    return {
      total: agents.length,
      buyersAgents: agents.filter(a => a.type === 'buyer').length,
      sellersAgents: agents.filter(a => a.type === 'seller').length,
      both: agents.filter(a => a.type === 'both').length,
      isas: isas.length,
      osas: osas.length
    };
  }

  /**
   * Get new agents in period
   */
  getNewAgents(teamMembers, startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);

    return teamMembers.filter(m => {
      const joinDate = new Date(m.createdAt);
      return joinDate >= start && joinDate <= end;
    }).length;
  }

  /**
   * Calculate retention metrics
   */
  calculateRetention(teamMembers) {
    const agents = teamMembers.filter(m => m.role === 'Agent');
    const now = new Date();
    
    // Active agents (logged in within last 30 days)
    const active30d = agents.filter(a => {
      const lastLogin = new Date(a.lastLoginAt);
      return (now - lastLogin) < (30 * 24 * 60 * 60 * 1000);
    });

    // Agents with production (would need transaction data)
    const withProduction = agents.filter(a => a.transactionCount > 0);

    return {
      totalAgents: agents.length,
      active30d: active30d.length,
      activeRate: agents.length > 0 ? ((active30d.length / agents.length) * 100).toFixed(1) : 0,
      withProduction: withProduction.length,
      productionRate: agents.length > 0 ? ((withProduction.length / agents.length) * 100).toFixed(1) : 0
    };
  }

  /**
   * Calculate growth metrics
   */
  calculateGrowth(teamMembers, startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const days = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
    
    const newAgents = this.getNewAgents(teamMembers, startDate, endDate);
    const monthlyRate = days > 0 ? ((newAgents / days) * 30).toFixed(1) : 0;

    return {
      newThisPeriod: newAgents,
      monthlyRate: parseFloat(monthlyRate),
      target: 4, // Target: 4 new agents per month
      onTrack: parseFloat(monthlyRate) >= 4
    };
  }
}

module.exports = RecruitingKPI;
