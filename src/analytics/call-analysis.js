/**
 * Call Analysis Module
 * Analyze call outcomes, track appointment asks, identify coaching opportunities
 */

const LoftyAPI = require('../api/lofty');
const Storage = require('../utils/storage');
const { log } = require('../utils/calculations');

class CallAnalysis {
  constructor() {
    this.api = new LoftyAPI();
    this.storage = new Storage();
    
    // Keywords that indicate appointment interest
    this.appointmentKeywords = [
      'schedule', 'appointment', 'meet', 'viewing', 'showing', 
      'see the house', 'tour', 'available', 'when can', 'looking at',
      'interested in seeing', 'want to see', 'like to see'
    ];
    
    // Keywords that indicate objections
    this.objectionKeywords = [
      'not interested', 'too expensive', 'already have', 'working with',
      'just looking', 'not ready', 'maybe later', 'need to think',
      'call me back', 'too soon'
    ];
  }

  /**
   * Analyze calls for a date range
   */
  async analyzeCalls(startDate, endDate, userId = null) {
    try {
      const calls = await this.api.getCalls({ startDate, endDate, userId });
      
      const analysis = {
        period: { startDate, endDate },
        summary: this.summarizeCalls(calls),
        outcomes: this.analyzeOutcomes(calls),
        appointmentAsks: this.trackAppointmentAsks(calls),
        objections: this.identifyObjections(calls),
        coaching: this.identifyCoachingOpportunities(calls),
        patterns: this.detectPatterns(calls),
        byISA: this.analyzeByISA(calls)
      };

      // Store analysis
      this.storage.saveSnapshot('call_analysis', analysis);

      return analysis;
    } catch (error) {
      log(`Call analysis failed: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Summarize call metrics
   */
  summarizeCalls(calls) {
    const total = calls.length;
    const answered = calls.filter(c => c.answered || c.duration > 0).length;
    const voicemail = calls.filter(c => c.voicemail || c.outcome === 'Voicemail').length;
    const noAnswer = calls.filter(c => !c.answered && c.duration === 0).length;
    
    const totalDuration = calls.reduce((sum, c) => sum + (c.duration || 0), 0);
    const avgDuration = total > 0 ? totalDuration / total : 0;
    
    // Talk time buckets
    const buckets = {
      '0-30s': calls.filter(c => (c.duration || 0) > 0 && c.duration <= 30).length,
      '30s-2m': calls.filter(c => c.duration > 30 && c.duration <= 120).length,
      '2m-5m': calls.filter(c => c.duration > 120 && c.duration <= 300).length,
      '5m+': calls.filter(c => c.duration > 300).length
    };

    return {
      total,
      answered,
      voicemail,
      noAnswer,
      answerRate: total > 0 ? ((answered / total) * 100).toFixed(1) : 0,
      totalDuration: Math.round(totalDuration / 60), // minutes
      avgDuration: Math.round(avgDuration),
      durationBuckets: buckets
    };
  }

  /**
   * Analyze call outcomes
   */
  analyzeOutcomes(calls) {
    const outcomes = {};
    
    calls.forEach(call => {
      const outcome = call.outcome || 'No Outcome';
      if (!outcomes[outcome]) {
        outcomes[outcome] = { count: 0, totalDuration: 0 };
      }
      outcomes[outcome].count++;
      outcomes[outcome].totalDuration += (call.duration || 0);
    });

    // Calculate percentages and averages
    const total = calls.length;
    return Object.entries(outcomes).map(([outcome, data]) => ({
      outcome,
      count: data.count,
      percentage: total > 0 ? ((data.count / total) * 100).toFixed(1) : 0,
      avgDuration: data.count > 0 ? Math.round(data.totalDuration / data.count) : 0
    })).sort((a, b) => b.count - a.count);
  }

  /**
   * Track appointment setting asks
   */
  trackAppointmentAsks(calls) {
    const withNotes = calls.filter(c => c.notes || c.recordingTranscript);
    
    const asks = {
      total: 0,
      successful: 0,
      declined: 0,
      pending: 0,
      details: []
    };

    withNotes.forEach(call => {
      const text = (call.notes || '') + ' ' + (call.recordingTranscript || '').toLowerCase();
      
      // Check for appointment keywords
      const hasAsk = this.appointmentKeywords.some(kw => text.includes(kw.toLowerCase()));
      
      if (hasAsk) {
        asks.total++;
        
        const outcome = call.outcome || '';
        if (outcome.includes('Appointment') || outcome.includes('Set')) {
          asks.successful++;
        } else if (this.objectionKeywords.some(kw => text.includes(kw.toLowerCase()))) {
          asks.declined++;
        } else {
          asks.pending++;
        }
        
        asks.details.push({
          callId: call.id,
          leadId: call.leadId,
          duration: call.duration,
          outcome: call.outcome,
          timestamp: call.createdAt
        });
      }
    });

    asks.successRate = asks.total > 0 ? ((asks.successful / asks.total) * 100).toFixed(1) : 0;
    
    return asks;
  }

  /**
   * Identify common objections
   */
  identifyObjections(calls) {
    const withNotes = calls.filter(c => c.notes || c.recordingTranscript);
    const objections = {};

    withNotes.forEach(call => {
      const text = (call.notes || '') + ' ' + (call.recordingTranscript || '').toLowerCase();
      
      this.objectionKeywords.forEach(kw => {
        if (text.includes(kw.toLowerCase())) {
          if (!objections[kw]) {
            objections[kw] = { count: 0, calls: [] };
          }
          objections[kw].count++;
          if (objections[kw].calls.length < 5) {
            objections[kw].calls.push({
              callId: call.id,
              duration: call.duration,
              timestamp: call.createdAt
            });
          }
        }
      });
    });

    return Object.entries(objections)
      .map(([objection, data]) => ({ objection, ...data }))
      .sort((a, b) => b.count - a.count);
  }

  /**
   * Identify coaching opportunities
   */
  identifyCoachingOpportunities(calls) {
    const opportunities = [];

    // Pattern 1: Short calls without appointment set
    const shortCalls = calls.filter(c => 
      (c.duration || 0) < 60 && 
      c.outcome !== 'Appointment Set' &&
      c.outcome !== 'Contacted'
    );
    
    if (shortCalls.length > 0) {
      opportunities.push({
        type: 'short_calls',
        title: 'Very Short Calls',
        description: `${shortCalls.length} calls under 60 seconds without meaningful outcome`,
        count: shortCalls.length,
        recommendation: 'Work on call openers and building rapport',
        priority: 'high'
      });
    }

    // Pattern 2: High voicemail rate
    const voicemailRate = calls.filter(c => c.voicemail || c.outcome === 'Voicemail').length / calls.length;
    if (voicemailRate > 0.6) {
      opportunities.push({
        type: 'voicemail_rate',
        title: 'High Voicemail Rate',
        description: `${(voicemailRate * 100).toFixed(1)}% of calls go to voicemail`,
        count: Math.round(voicemailRate * calls.length),
        recommendation: 'Adjust calling times; improve voicemail scripts',
        priority: 'medium'
      });
    }

    // Pattern 3: Long calls without appointments
    const longNoAppt = calls.filter(c => 
      (c.duration || 0) > 300 && 
      c.outcome !== 'Appointment Set'
    );
    
    if (longNoAppt.length > 0) {
      opportunities.push({
        type: 'long_calls_no_appt',
        title: 'Long Calls Without Appointments',
        description: `${longNoAppt.length} calls over 5 minutes with no appointment set`,
        count: longNoAppt.length,
        recommendation: 'Focus on asking for appointment earlier in call',
        priority: 'high'
      });
    }

    // Pattern 4: Multiple calls to same lead without contact
    const leadCallCounts = {};
    calls.forEach(c => {
      leadCallCounts[c.leadId] = (leadCallCounts[c.leadId] || 0) + 1;
    });
    
    const repeatNoContact = Object.entries(leadCallCounts)
      .filter(([leadId, count]) => count > 3)
      .length;
    
    if (repeatNoContact > 0) {
      opportunities.push({
        type: 'repeat_no_contact',
        title: 'Multiple Calls Without Contact',
        description: `${repeatNoContact} leads called 4+ times without reaching`,
        count: repeatNoContact,
        recommendation: 'Try different contact methods (text, email)',
        priority: 'medium'
      });
    }

    return opportunities;
  }

  /**
   * Detect call patterns
   */
  detectPatterns(calls) {
    const patterns = {
      timeOfDay: this.analyzeTimeOfDay(calls),
      dayOfWeek: this.analyzeDayOfWeek(calls),
      callSequence: this.analyzeCallSequence(calls)
    };

    return patterns;
  }

  /**
   * Analyze best times to call
   */
  analyzeTimeOfDay(calls) {
    const hours = {};
    
    for (let i = 8; i <= 20; i++) {
      hours[i] = { calls: 0, answered: 0, appointments: 0 };
    }

    calls.forEach(call => {
      const hour = new Date(call.createdAt).getHours();
      if (hours[hour]) {
        hours[hour].calls++;
        if (call.answered) hours[hour].answered++;
        if (call.outcome === 'Appointment Set') hours[hour].appointments++;
      }
    });

    return Object.entries(hours).map(([hour, data]) => ({
      hour: parseInt(hour),
      calls: data.calls,
      answerRate: data.calls > 0 ? ((data.answered / data.calls) * 100).toFixed(1) : 0,
      appointmentRate: data.calls > 0 ? ((data.appointments / data.calls) * 100).toFixed(1) : 0
    }));
  }

  /**
   * Analyze best days to call
   */
  analyzeDayOfWeek(calls) {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const stats = days.map(day => ({ day, calls: 0, answered: 0, appointments: 0 }));

    calls.forEach(call => {
      const dayIndex = new Date(call.createdAt).getDay();
      stats[dayIndex].calls++;
      if (call.answered) stats[dayIndex].answered++;
      if (call.outcome === 'Appointment Set') stats[dayIndex].appointments++;
    });

    return stats.map(d => ({
      ...d,
      answerRate: d.calls > 0 ? ((d.answered / d.calls) * 100).toFixed(1) : 0
    }));
  }

  /**
   * Analyze call sequence patterns
   */
  analyzeCallSequence(calls) {
    // Group by lead
    const byLead = {};
    calls.forEach(call => {
      if (!byLead[call.leadId]) byLead[call.leadId] = [];
      byLead[call.leadId].push(call);
    });

    // Sort each lead's calls by time
    Object.values(byLead).forEach(leadCalls => {
      leadCalls.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    });

    // Find conversion rates by attempt number
    const attemptStats = {};
    Object.values(byLead).forEach(leadCalls => {
      leadCalls.forEach((call, index) => {
        const attempt = index + 1;
        if (!attemptStats[attempt]) {
          attemptStats[attempt] = { calls: 0, answered: 0, appointments: 0 };
        }
        attemptStats[attempt].calls++;
        if (call.answered) attemptStats[attempt].answered++;
        if (call.outcome === 'Appointment Set') attemptStats[attempt].appointments++;
      });
    });

    return Object.entries(attemptStats).map(([attempt, data]) => ({
      attempt: parseInt(attempt),
      calls: data.calls,
      answerRate: data.calls > 0 ? ((data.answered / data.calls) * 100).toFixed(1) : 0,
      appointmentRate: data.calls > 0 ? ((data.appointments / data.calls) * 100).toFixed(1) : 0
    }));
  }

  /**
   * Analyze calls by ISA
   */
  analyzeByISA(calls) {
    const byISA = {};

    calls.forEach(call => {
      const isaId = call.userId || 'unknown';
      const isaName = call.user?.name || 'Unknown';
      
      if (!byISA[isaId]) {
        byISA[isaId] = {
          id: isaId,
          name: isaName,
          calls: 0,
          answered: 0,
          appointments: 0,
          totalDuration: 0
        };
      }
      
      byISA[isaId].calls++;
      if (call.answered) byISA[isaId].answered++;
      if (call.outcome === 'Appointment Set') byISA[isaId].appointments++;
      byISA[isaId].totalDuration += (call.duration || 0);
    });

    return Object.values(byISA).map(isa => ({
      ...isa,
      answerRate: isa.calls > 0 ? ((isa.answered / isa.calls) * 100).toFixed(1) : 0,
      appointmentRate: isa.calls > 0 ? ((isa.appointments / isa.calls) * 100).toFixed(1) : 0,
      avgDuration: isa.calls > 0 ? Math.round(isa.totalDuration / isa.calls) : 0
    })).sort((a, b) => b.appointments - a.appointments);
  }

  /**
   * Format analysis as text report
   */
  formatAsText(analysis) {
    const lines = [
      '📞 CALL ANALYSIS REPORT',
      `Period: ${analysis.period.startDate} to ${analysis.period.endDate}`,
      '',
      'SUMMARY:',
      `  Total Calls: ${analysis.summary.total}`,
      `  Answer Rate: ${analysis.summary.answerRate}%`,
      `  Avg Duration: ${analysis.summary.avgDuration}s`,
      `  Total Talk Time: ${analysis.summary.totalDuration} minutes`,
      '',
      'TOP OUTCOMES:'
    ];

    analysis.outcomes.slice(0, 5).forEach(o => {
      lines.push(`  ${o.outcome}: ${o.count} (${o.percentage}%)`);
    });

    lines.push('');
    lines.push('APPOINTMENT ASKS:');
    lines.push(`  Total Asks: ${analysis.appointmentAsks.total}`);
    lines.push(`  Successful: ${analysis.appointmentAsks.successful} (${analysis.appointmentAsks.successRate}%)`);
    lines.push(`  Declined: ${analysis.appointmentAsks.declined}`);

    if (analysis.coaching.length > 0) {
      lines.push('');
      lines.push('COACHING OPPORTUNITIES:');
      analysis.coaching.forEach(c => {
        lines.push(`  ${c.priority === 'high' ? '🔴' : '🟡'} ${c.title}: ${c.description}`);
        lines.push(`    → ${c.recommendation}`);
      });
    }

    return lines.join('\n');
  }
}

module.exports = CallAnalysis;

// Run if called directly
if (require.main === module) {
  const analyzer = new CallAnalysis();
  
  const endDate = new Date().toISOString().split('T')[0];
  const startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  
  analyzer.analyzeCalls(startDate, endDate)
    .then(result => {
      console.log(analyzer.formatAsText(result));
    })
    .catch(err => {
      console.error('Analysis failed:', err);
      process.exit(1);
    });
}
