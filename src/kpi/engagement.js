/**
 * Engagement KPI Module
 * Tracks agent activity and participation
 */

class EngagementKPI {
  constructor(loftyAPI) {
    this.api = loftyAPI;
  }

  /**
   * Get agent engagement metrics
   */
  async getEngagementMetrics(startDate, endDate) {
    const [teamMembers, tasks, logs] = await Promise.all([
      this.api.getTeamMembers(),
      this.api.getTasks({ startDate, endDate, status: 'completed' }),
      this.api.getSystemLogs({ startDate, endDate })
    ]);

    return {
      activity: this.calculateActivity(teamMembers, tasks, logs),
      byAgent: this.calculateByAgent(teamMembers, tasks, logs, startDate, endDate)
    };
  }

  /**
   * Calculate overall activity metrics
   */
  calculateActivity(teamMembers, tasks, logs) {
    const agents = teamMembers.filter(m => m.role === 'Agent');
    
    return {
      totalAgents: agents.length,
      tasksCompleted: tasks.length,
      avgTasksPerAgent: agents.length > 0 ? (tasks.length / agents.length).toFixed(1) : 0,
      systemActivity: logs.length
    };
  }

  /**
   * Calculate per-agent engagement
   */
  calculateByAgent(teamMembers, tasks, logs, startDate, endDate) {
    const agents = teamMembers.filter(m => m.role === 'Agent');
    
    return agents.map(agent => {
      const agentTasks = tasks.filter(t => t.userId === agent.id || t.assigneeId === agent.id);
      const agentLogs = logs.filter(l => l.userId === agent.id);
      
      return {
        id: agent.id,
        name: agent.name,
        tasksCompleted: agentTasks.length,
        systemActivity: agentLogs.length,
        lastLogin: agent.lastLoginAt,
        engagementScore: this.calculateEngagementScore(agentTasks.length, agentLogs.length)
      };
    }).sort((a, b) => b.engagementScore - a.engagementScore);
  }

  /**
   * Calculate engagement score (0-100)
   */
  calculateEngagementScore(tasks, activity) {
    // Simple scoring: tasks worth 5 points each, activity worth 1 point each
    const score = Math.min((tasks * 5) + activity, 100);
    return score;
  }
}

module.exports = EngagementKPI;
