/**
 * Finance KPI Module
 * Tracks revenue and profitability metrics
 */

class FinanceKPI {
  constructor(loftyAPI) {
    this.api = loftyAPI;
  }

  /**
   * Get financial metrics
   */
  async getFinancialMetrics(startDate, endDate) {
    const transactions = await this.api.getTransactions({ startDate, endDate });
    
    return {
      gci: this.calculateGCI(transactions),
      volume: this.calculateVolume(transactions),
      byMonth: this.calculateByMonth(transactions),
      growth: await this.calculateGrowth(startDate, endDate)
    };
  }

  /**
   * Calculate Gross Commission Income
   */
  calculateGCI(transactions) {
    const closed = transactions.filter(t => t.status === 'closed');
    
    let totalGCI = 0;
    for (const trans of closed) {
      const price = parseFloat(trans.price || 0);
      const commissionRate = parseFloat(trans.commissionRate || 0.03); // Default 3%
      totalGCI += price * commissionRate;
    }

    return {
      total: totalGCI.toFixed(2),
      perDeal: closed.length > 0 ? (totalGCI / closed.length).toFixed(2) : 0,
      dealCount: closed.length
    };
  }

  /**
   * Calculate sales volume
   */
  calculateVolume(transactions) {
    const closed = transactions.filter(t => t.status === 'closed');
    const totalVolume = closed.reduce((sum, t) => sum + parseFloat(t.price || 0), 0);

    return {
      total: totalVolume.toFixed(0),
      perDeal: closed.length > 0 ? (totalVolume / closed.length).toFixed(0) : 0,
      dealCount: closed.length
    };
  }

  /**
   * Calculate by month
   */
  calculateByMonth(transactions) {
    const months = {};

    for (const trans of transactions) {
      if (trans.status !== 'closed') continue;
      
      const month = trans.closedDate 
        ? new Date(trans.closedDate).toLocaleString('default', { month: 'short', year: 'numeric' })
        : 'Unknown';
      
      if (!months[month]) {
        months[month] = { count: 0, volume: 0, gci: 0 };
      }
      
      const price = parseFloat(trans.price || 0);
      const commissionRate = parseFloat(trans.commissionRate || 0.03);
      
      months[month].count++;
      months[month].volume += price;
      months[month].gci += price * commissionRate;
    }

    return Object.entries(months)
      .map(([month, data]) => ({
        month,
        count: data.count,
        volume: data.volume.toFixed(0),
        gci: data.gci.toFixed(2)
      }))
      .sort((a, b) => new Date(a.month) - new Date(b.month));
  }

  /**
   * Calculate growth vs previous period
   */
  async calculateGrowth(currentStart, currentEnd) {
    const currentTrans = await this.api.getTransactions({ 
      startDate: currentStart, 
      endDate: currentEnd 
    });

    // Calculate previous period
    const currentStartDate = new Date(currentStart);
    const currentEndDate = new Date(currentEnd);
    const periodLength = currentEndDate - currentStartDate;
    
    const prevEndDate = new Date(currentStartDate.getTime() - 1);
    const prevStartDate = new Date(prevEndDate.getTime() - periodLength);

    const previousTrans = await this.api.getTransactions({ 
      startDate: prevStartDate.toISOString(), 
      endDate: prevEndDate.toISOString() 
    });

    const currentGCI = parseFloat(this.calculateGCI(currentTrans).total);
    const previousGCI = parseFloat(this.calculateGCI(previousTrans).total);
    
    const change = previousGCI > 0 
      ? ((currentGCI - previousGCI) / previousGCI * 100).toFixed(1)
      : 0;

    return {
      current: currentGCI.toFixed(2),
      previous: previousGCI.toFixed(2),
      change: `${change > 0 ? '+' : ''}${change}%`,
      isPositive: parseFloat(change) >= 0,
      targetGrowth: 50, // 50% annual growth target
      onTrack: parseFloat(change) >= 0
    };
  }

  /**
   * Get pending revenue forecast
   */
  async getPendingRevenue() {
    const pending = await this.api.getTransactions({ status: 'pending' });
    
    let totalPendingGCI = 0;
    for (const trans of pending) {
      const price = parseFloat(trans.price || 0);
      const commissionRate = parseFloat(trans.commissionRate || 0.03);
      totalPendingGCI += price * commissionRate;
    }

    return {
      pendingDeals: pending.length,
      pendingGCI: totalPendingGCI.toFixed(2),
      pendingVolume: pending.reduce((sum, t) => sum + parseFloat(t.price || 0), 0).toFixed(0)
    };
  }
}

module.exports = FinanceKPI;
