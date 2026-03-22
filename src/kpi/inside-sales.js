/**
 * Inside Sales KPI Module
 * Tracks ISA performance metrics
 */

class InsideSalesKPI {
  constructor(loftyAPI) {
    this.api = loftyAPI;
  }

  /**
   * Get ISA performance for a date range
   */
  async getISAPerformance(startDate, endDate, userId = null) {
    const [calls, texts, tasks, appointments] = await Promise.all([
      this.api.getCalls({ startDate, endDate, userId }),
      this.api.getTextHistory({ startDate, endDate }),
      this.api.getTasks({ startDate, endDate, userId }),
      this.api.getAppointments({ startDate, endDate, userId })
    ]);

    return this.calculateMetrics(calls, texts, tasks, appointments, startDate, endDate);
  }

  /**
   * Calculate ISA metrics from raw data
   */
  calculateMetrics(calls, texts, tasks, appointments, startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const days = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));

    // Call metrics
    const totalCalls = calls.length || 0;
    const totalTalkTimeSeconds = calls.reduce((sum, call) => sum + (call.duration || 0), 0);
    const totalTalkTimeHours = totalTalkTimeSeconds / 3600;
    const avgTalkTimeMinutes = totalCalls > 0 ? (totalTalkTimeSeconds / totalCalls / 60).toFixed(1) : 0;

    // Contact metrics (answered "planning to move in 3-6 months")
    const contacts = calls.filter(c => c.outcome === 'Contacted' || c.answered).length;
    const contactRate = totalCalls > 0 ? ((contacts / totalCalls) * 100).toFixed(1) : 0;

    // Text metrics
    const textsSent = texts.length || 0;
    const textResponses = texts.filter(t => t.incoming).length;

    // Task metrics
    const tasksCompleted = tasks.filter(t => t.status === 'completed').length;
    const tasksCreated = tasks.length || 0;
    const taskCompletionRate = tasksCreated > 0 ? ((tasksCompleted / tasksCreated) * 100).toFixed(1) : 0;

    // Appointment metrics
    const appointmentsSet = appointments.length || 0;
    const appointmentsHeld = appointments.filter(a => a.status === 'completed' || a.showed).length;
    const showRate = appointmentsSet > 0 ? ((appointmentsHeld / appointmentsSet) * 100).toFixed(1) : 0;

    // Conversion metrics
    const appointmentsPerContact = contacts > 0 ? (appointmentsSet / contacts).toFixed(2) : 0;
    const conversionRate = contacts > 0 ? ((appointmentsSet / contacts) * 100).toFixed(1) : 0;

    return {
      period: { startDate, endDate, days },
      calls: {
        total: totalCalls,
        dailyAverage: (totalCalls / days).toFixed(1),
        talkTimeHours: totalTalkTimeHours.toFixed(2),
        talkTimeDaily: (totalTalkTimeHours / days).toFixed(2),
        avgDurationMinutes: avgTalkTimeMinutes,
        target: 100 * days // 100 calls/day target
      },
      contacts: {
        total: contacts,
        rate: contactRate,
        dailyAverage: (contacts / days).toFixed(1),
        target: 20 * days // 20 contacts/day target
      },
      texts: {
        sent: textsSent,
        responses: textResponses,
        responseRate: textsSent > 0 ? ((textResponses / textsSent) * 100).toFixed(1) : 0
      },
      tasks: {
        created: tasksCreated,
        completed: tasksCompleted,
        completionRate: taskCompletionRate
      },
      appointments: {
        set: appointmentsSet,
        held: appointmentsHeld,
        showRate: showRate,
        dailyAverage: (appointmentsSet / days).toFixed(1),
        perContact: appointmentsPerContact,
        conversionRate: conversionRate,
        target: 3 * days // 3 appointments/day target
      },
      performance: {
        // Compare to targets
        callTargetMet: totalCalls >= (100 * days),
        talkTimeTargetMet: (totalTalkTimeHours / days) >= 6,
        appointmentTargetMet: appointmentsSet >= (3 * days),
        contactTargetMet: contacts >= (20 * days),
        conversionTargetMet: parseFloat(conversionRate) >= 50
      }
    };
  }

  /**
   * Get lead response time SLA metrics
   */
  async getResponseTimeMetrics(hours = 24) {
    const startDate = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
    
    const [leads, calls, texts] = await Promise.all([
      this.api.getLeads({ startDate, limit: 500 }),
      this.api.getCalls({ startDate }),
      this.api.getTextHistory({ startDate })
    ]);

    const slaMinutes = parseInt(process.env.SLA_RESPONSE_MINUTES) || 30;
    let withinSLA = 0;
    let outsideSLA = 0;
    let totalResponseTime = 0;
    let respondedCount = 0;

    for (const lead of leads) {
      const leadCreated = new Date(lead.createdAt);
      
      // Find first contact (call or text)
      const leadCalls = calls.filter(c => c.leadId === lead.id);
      const leadTexts = texts.filter(t => t.leadId === lead.id);
      
      const firstCall = leadCalls.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))[0];
      const firstText = leadTexts.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))[0];
      
      const firstContact = firstCall && firstText 
        ? (new Date(firstCall.createdAt) < new Date(firstText.createdAt) ? firstCall : firstText)
        : (firstCall || firstText);

      if (firstContact) {
        const responseTime = new Date(firstContact.createdAt) - leadCreated;
        const responseMinutes = responseTime / (1000 * 60);
        
        totalResponseTime += responseMinutes;
        respondedCount++;
        
        if (responseMinutes <= slaMinutes) {
          withinSLA++;
        } else {
          outsideSLA++;
        }
      } else {
        // Not yet contacted
        const timeSinceLead = Date.now() - leadCreated;
        if (timeSinceLead > slaMinutes * 60 * 1000) {
          outsideSLA++;
        }
      }
    }

    const totalLeads = leads.length;
    const responseRate = totalLeads > 0 ? ((withinSLA + outsideSLA) / totalLeads * 100).toFixed(1) : 0;
    const slaCompliance = totalLeads > 0 ? ((withinSLA / totalLeads) * 100).toFixed(1) : 0;
    const avgResponseTime = respondedCount > 0 ? (totalResponseTime / respondedCount).toFixed(1) : 0;

    return {
      period: `${hours}h`,
      leads: totalLeads,
      withinSLA,
      outsideSLA,
      notContacted: totalLeads - withinSLA - outsideSLA,
      responseRate: `${responseRate}%`,
      slaCompliance: `${slaCompliance}%`,
      avgResponseTimeMinutes: avgResponseTime,
      targetCompliance: 90, // Target: 90% within SLA
      isCompliant: parseFloat(slaCompliance) >= 90
    };
  }

  /**
   * Get ISA scoreboard (ranked by performance)
   */
  async getISAScoreboard(startDate, endDate) {
    const teamMembers = await this.api.getTeamMembers();
    const isas = teamMembers.filter(m => m.role === 'ISA' || m.role === 'Inside Sales');

    const scores = await Promise.all(
      isas.map(async (isa) => {
        const metrics = await this.getISAPerformance(startDate, endDate, isa.id);
        return {
          id: isa.id,
          name: isa.name,
          email: isa.email,
          metrics,
          score: this.calculateISAScore(metrics)
        };
      })
    );

    return scores.sort((a, b) => b.score - a.score);
  }

  /**
   * Calculate overall ISA score (0-100)
   */
  calculateISAScore(metrics) {
    let score = 0;
    
    // Calls: 20 points (target: 100/day)
    const callRate = Math.min(metrics.calls.total / metrics.calls.target, 1);
    score += callRate * 20;
    
    // Talk time: 20 points (target: 6 hours/day)
    const talkTimeRate = Math.min(parseFloat(metrics.calls.talkTimeDaily) / 6, 1);
    score += talkTimeRate * 20;
    
    // Appointments: 30 points (target: 3/day)
    const apptRate = Math.min(metrics.appointments.set / metrics.appointments.target, 1);
    score += apptRate * 30;
    
    // Show rate: 15 points (target: 70%)
    const showRate = Math.min(parseFloat(metrics.appointments.showRate) / 70, 1);
    score += showRate * 15;
    
    // Conversion rate: 15 points (target: 50%)
    const conversionRate = Math.min(parseFloat(metrics.appointments.conversionRate) / 50, 1);
    score += conversionRate * 15;
    
    return Math.round(score);
  }

  /**
   * Identify leads needing immediate attention
   */
  async getStaleLeads(hours = 48) {
    const startDate = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
    
    const [leads, calls, texts, tasks] = await Promise.all([
      this.api.getLeads({ stage: 'New', limit: 200 }),
      this.api.getCalls({ startDate }),
      this.api.getTextHistory({ startDate }),
      this.api.getTasks({ startDate })
    ]);

    return leads.filter(lead => {
      const hasRecentCall = calls.some(c => c.leadId === lead.id);
      const hasRecentText = texts.some(t => t.leadId === lead.id);
      const hasRecentTask = tasks.some(t => t.leadId === lead.id);
      
      return !hasRecentCall && !hasRecentText && !hasRecentTask;
    }).map(lead => ({
      id: lead.id,
      name: lead.name,
      phone: lead.phone,
      email: lead.email,
      source: lead.source,
      createdAt: lead.createdAt,
      assignedTo: lead.assignee?.name || 'Unassigned',
      daysStale: Math.floor((Date.now() - new Date(lead.createdAt)) / (1000 * 60 * 60 * 24))
    }));
  }
}

module.exports = InsideSalesKPI;
