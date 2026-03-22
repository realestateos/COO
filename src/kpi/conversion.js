/**
 * Customer Conversion KPI Module
 * Tracks lead-to-close pipeline metrics
 */

class ConversionKPI {
  constructor(loftyAPI) {
    this.api = loftyAPI;
  }

  /**
   * Get full pipeline conversion metrics
   */
  async getPipelineMetrics(startDate, endDate) {
    const [leads, appointments, transactions, logs] = await Promise.all([
      this.api.getLeads({ startDate, endDate, limit: 1000 }),
      this.api.getAppointments({ startDate, endDate, status: 'completed' }),
      this.api.getTransactions({ startDate, endDate }),
      this.api.getSystemLogs({ startDate, endDate, type: 'stage_change' })
    ]);

    return {
      funnel: this.calculateFunnel(leads, appointments, transactions, logs),
      bySource: this.calculateBySource(leads, appointments, transactions),
      byAgent: this.calculateByAgent(leads, appointments, transactions),
      velocity: this.calculateVelocity(transactions, logs)
    };
  }

  /**
   * Calculate conversion funnel stages
   */
  calculateFunnel(leads, appointments, transactions, logs) {
    const totalLeads = leads.length;
    
    // Stage tracking based on system logs
    const contacted = logs.filter(l => 
      l.type === 'stage_change' && 
      (l.newStage === 'Contacted' || l.newStage === 'Attempting Contact')
    ).length;
    
    const appointmentsSet = appointments.length;
    const appointmentsHeld = appointments.filter(a => a.showed || a.status === 'completed').length;
    
    const signed = transactions.filter(t => 
      t.status === 'signed' || t.status === 'pending'
    ).length;
    
    const pending = transactions.filter(t => t.status === 'pending').length;
    const closed = transactions.filter(t => t.status === 'closed').length;

    return {
      lead: { count: totalLeads, conversion: 100 },
      contact: { 
        count: contacted, 
        conversion: totalLeads > 0 ? ((contacted / totalLeads) * 100).toFixed(1) : 0,
        target: 25
      },
      appointmentSet: { 
        count: appointmentsSet, 
        conversion: contacted > 0 ? ((appointmentsSet / contacted) * 100).toFixed(1) : 0,
        target: 50
      },
      appointmentHeld: { 
        count: appointmentsHeld, 
        conversion: appointmentsSet > 0 ? ((appointmentsHeld / appointmentsSet) * 100).toFixed(1) : 0,
        target: 70
      },
      signed: { 
        count: signed, 
        conversion: appointmentsHeld > 0 ? ((signed / appointmentsHeld) * 100).toFixed(1) : 0,
        target: 40
      },
      pending: { 
        count: pending, 
        conversion: signed > 0 ? ((pending / signed) * 100).toFixed(1) : 0,
        target: 80
      },
      closed: { 
        count: closed, 
        conversion: pending > 0 ? ((closed / pending) * 100).toFixed(1) : 0,
        target: 95
      },
      overall: {
        leadToClose: totalLeads > 0 ? ((closed / totalLeads) * 100).toFixed(1) : 0,
        leadsPerClose: closed > 0 ? (totalLeads / closed).toFixed(1) : 0
      }
    };
  }

  /**
   * Calculate metrics by lead source
   */
  calculateBySource(leads, appointments, transactions) {
    const sources = {};

    // Group by source
    for (const lead of leads) {
      const source = lead.source || 'Unknown';
      if (!sources[source]) {
        sources[source] = { leads: 0, appointments: 0, signed: 0, closed: 0, volume: 0 };
      }
      sources[source].leads++;
    }

    for (const appt of appointments) {
      const source = appt.lead?.source || 'Unknown';
      if (sources[source]) sources[source].appointments++;
    }

    for (const trans of transactions) {
      const source = trans.lead?.source || 'Unknown';
      if (sources[source]) {
        if (trans.status === 'signed' || trans.status === 'pending') {
          sources[source].signed++;
        }
        if (trans.status === 'closed') {
          sources[source].closed++;
          sources[source].volume += parseFloat(trans.price || 0);
        }
      }
    }

    // Calculate rates and return sorted by volume
    return Object.entries(sources)
      .map(([source, data]) => ({
        source,
        ...data,
        appointmentRate: data.leads > 0 ? ((data.appointments / data.leads) * 100).toFixed(1) : 0,
        closeRate: data.leads > 0 ? ((data.closed / data.leads) * 100).toFixed(1) : 0,
        avgDealSize: data.closed > 0 ? (data.volume / data.closed).toFixed(0) : 0
      }))
      .sort((a, b) => b.volume - a.volume);
  }

  /**
   * Calculate metrics by agent
   */
  calculateByAgent(leads, appointments, transactions) {
    const agents = {};

    for (const trans of transactions) {
      const agentName = trans.agent?.name || trans.assignee?.name || 'Unassigned';
      if (!agents[agentName]) {
        agents[agentName] = { 
          signed: 0, 
          pending: 0, 
          closed: 0, 
          volume: 0,
          buyerDeals: 0,
          sellerDeals: 0
        };
      }

      if (trans.status === 'signed') agents[agentName].signed++;
      if (trans.status === 'pending') agents[agentName].pending++;
      if (trans.status === 'closed') {
        agents[agentName].closed++;
        agents[agentName].volume += parseFloat(trans.price || 0);
        if (trans.type === 'buyer') agents[agentName].buyerDeals++;
        if (trans.type === 'seller') agents[agentName].sellerDeals++;
      }
    }

    return Object.entries(agents)
      .map(([name, data]) => ({
        name,
        ...data,
        avgDealSize: data.closed > 0 ? (data.volume / data.closed).toFixed(0) : 0
      }))
      .sort((a, b) => b.volume - a.volume);
  }

  /**
   * Calculate pipeline velocity (days in each stage)
   */
  calculateVelocity(transactions, logs) {
    let totalDIM = 0; // Days In Market (buyers)
    let totalDOM = 0; // Days On Market (sellers)
    let buyerCount = 0;
    let sellerCount = 0;

    for (const trans of transactions) {
      if (trans.status === 'closed' && trans.closedDate && trans.createdAt) {
        const days = Math.ceil(
          (new Date(trans.closedDate) - new Date(trans.createdAt)) / (1000 * 60 * 60 * 24)
        );

        if (trans.type === 'buyer') {
          totalDIM += days;
          buyerCount++;
        } else if (trans.type === 'seller') {
          totalDOM += days;
          sellerCount++;
        }
      }
    }

    return {
      avgDIM: buyerCount > 0 ? (totalDIM / buyerCount).toFixed(1) : 0,
      avgDOM: sellerCount > 0 ? (totalDOM / sellerCount).toFixed(1) : 0,
      buyerCount,
      sellerCount
    };
  }

  /**
   * Get pending pipeline value
   */
  async getPendingPipeline() {
    const transactions = await this.api.getTransactions({ status: 'pending' });
    
    const totalValue = transactions.reduce((sum, t) => sum + parseFloat(t.price || 0), 0);
    const count = transactions.length;
    
    // Group by closing month
    const byMonth = {};
    for (const trans of transactions) {
      const month = trans.closingDate 
        ? new Date(trans.closingDate).toLocaleString('default', { month: 'short', year: 'numeric' })
        : 'TBD';
      
      if (!byMonth[month]) {
        byMonth[month] = { count: 0, value: 0 };
      }
      byMonth[month].count++;
      byMonth[month].value += parseFloat(trans.price || 0);
    }

    return {
      totalPending: count,
      totalValue: totalValue.toFixed(0),
      avgDealSize: count > 0 ? (totalValue / count).toFixed(0) : 0,
      byMonth: Object.entries(byMonth)
        .map(([month, data]) => ({ month, ...data }))
        .sort((a, b) => new Date(a.month) - new Date(b.month))
    };
  }

  /**
   * Get deals at risk (stalled in stage)
   */
  async getDealsAtRisk(daysThreshold = 7) {
    const transactions = await this.api.getTransactions({ status: 'pending' });
    const now = Date.now();
    const threshold = daysThreshold * 24 * 60 * 60 * 1000;

    return transactions
      .filter(t => {
        const lastActivity = t.lastActivityAt || t.updatedAt;
        return (now - new Date(lastActivity)) > threshold;
      })
      .map(t => ({
        id: t.id,
        address: t.property?.address || 'Unknown',
        agent: t.agent?.name || 'Unassigned',
        price: t.price,
        status: t.status,
        daysSinceActivity: Math.floor((now - new Date(t.lastActivityAt || t.updatedAt)) / (1000 * 60 * 60 * 24)),
        closingDate: t.closingDate
      }))
      .sort((a, b) => b.daysSinceActivity - a.daysSinceActivity);
  }

  /**
   * Calculate success rate (closed before expiration)
   */
  async getSuccessRate(startDate, endDate) {
    const transactions = await this.api.getTransactions({ startDate, endDate });
    
    const signed = transactions.filter(t => 
      t.status === 'signed' || t.status === 'pending' || t.status === 'closed'
    );
    
    const closed = transactions.filter(t => t.status === 'closed');
    const expired = transactions.filter(t => t.status === 'expired');
    
    const total = signed.length + expired.length;
    
    return {
      totalSigned: signed.length,
      closed: closed.length,
      expired: expired.length,
      successRate: total > 0 ? ((closed.length / total) * 100).toFixed(1) : 0,
      target: 85
    };
  }
}

module.exports = ConversionKPI;
