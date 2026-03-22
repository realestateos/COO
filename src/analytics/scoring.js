/**
 * Predictive Lead Scoring
 * Score leads 0-100 based on attributes, behavior, and engagement
 */

const LoftyAPI = require('../api/lofty');
const Storage = require('../utils/storage');
const { log } = require('../utils/calculations');

class LeadScoring {
  constructor() {
    this.api = new LoftyAPI();
    this.storage = new Storage();
    
    // Scoring weights (must sum to 100)
    this.weights = {
      source: 15,
      behavior: 30,
      engagement: 25,
      demographics: 15,
      timing: 15
    };
  }

  /**
   * Score a single lead
   */
  async scoreLead(lead) {
    try {
      // Fetch lead activities
      const [calls, texts, emails, appointments] = await Promise.all([
        this.api.getCalls({ leadId: lead.id, limit: 50 }),
        this.api.getTextHistory({ leadId: lead.id, limit: 50 }),
        this.api.getEmailHistory({ leadId: lead.id, limit: 50 }),
        this.api.getAppointments({ leadId: lead.id })
      ]);

      const scores = {
        source: this.scoreSource(lead),
        behavior: this.scoreBehavior(lead, calls, texts, appointments),
        engagement: this.scoreEngagement(calls, texts, emails),
        demographics: this.scoreDemographics(lead),
        timing: this.scoreTiming(lead, calls)
      };

      // Calculate weighted total
      const totalScore = Math.round(
        scores.source * (this.weights.source / 100) +
        scores.behavior * (this.weights.behavior / 100) +
        scores.engagement * (this.weights.engagement / 100) +
        scores.demographics * (this.weights.demographics / 100) +
        scores.timing * (this.weights.timing / 100)
      );

      // Determine priority
      const priority = this.determinePriority(totalScore);

      // Factors that contributed to score
      const factors = this.identifyFactors(scores, lead);

      const result = {
        leadId: lead.id,
        leadName: lead.name,
        totalScore: Math.min(100, Math.max(0, totalScore)),
        priority,
        componentScores: scores,
        factors,
        lastCalculated: new Date().toISOString()
      };

      // Store score
      this.storage.saveSnapshot('lead_score', result);

      return result;
    } catch (error) {
      log(`Failed to score lead ${lead.id}: ${error.message}`, 'error');
      return { leadId: lead.id, totalScore: 50, priority: 'medium', error: error.message };
    }
  }

  /**
   * Score based on lead source
   */
  scoreSource(lead) {
    const sourceScores = {
      'Referral': 100,
      'Past Client': 95,
      'Sphere': 90,
      'Open House': 85,
      'Sign Call': 80,
      'Zillow': 70,
      'Realtor.com': 65,
      'Google': 60,
      'Facebook': 55,
      'Instagram': 50,
      'Paid': 50,
      'Website': 55,
      'Unknown': 40
    };

    return sourceScores[lead.source] || 50;
  }

  /**
   * Score based on lead behavior
   */
  scoreBehavior(lead, calls, texts, appointments) {
    let score = 50;

    // +30: Has scheduled appointment
    if (appointments.length > 0) {
      score += 30;
    }

    // +20: Responded to text
    const textResponses = texts.filter(t => t.incoming).length;
    if (textResponses > 0) {
      score += 20;
    }

    // +15: Answered call
    const answeredCalls = calls.filter(c => c.answered).length;
    if (answeredCalls > 0) {
      score += 15;
    }

    // +10: Has price range specified
    if (lead.priceRange || lead.budget) {
      score += 10;
    }

    // +10: Has timeline specified
    if (lead.timeline || lead.timeframe) {
      score += 10;
    }

    // +5: Viewed properties
    if (lead.propertyViews > 0) {
      score += Math.min(lead.propertyViews * 2, 10);
    }

    // -20: Marked as cold/not interested
    if (lead.stage === 'Cold' || lead.status === 'Not Interested') {
      score -= 20;
    }

    // -15: Unsubscribed
    if (lead.unsubscribed) {
      score -= 15;
    }

    return Math.min(100, Math.max(0, score));
  }

  /**
   * Score based on engagement level
   */
  scoreEngagement(calls, texts, emails) {
    let score = 30; // Base score

    // Recent activity (last 7 days)
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recentCalls = calls.filter(c => new Date(c.createdAt) > weekAgo).length;
    const recentTexts = texts.filter(t => new Date(t.createdAt) > weekAgo).length;
    const recentEmails = emails.filter(e => new Date(e.createdAt) > weekAgo).length;

    // +30: Recent call activity
    score += Math.min(recentCalls * 15, 30);

    // +20: Recent text activity
    score += Math.min(recentTexts * 10, 20);

    // +10: Recent email activity
    score += Math.min(recentEmails * 5, 10);

    // +10: Email opened
    const openedEmails = emails.filter(e => e.opened).length;
    score += Math.min(openedEmails * 5, 10);

    // +15: Long conversations
    const totalTalkTime = calls.reduce((sum, c) => sum + (c.duration || 0), 0);
    if (totalTalkTime > 300) score += 15; // 5+ minutes
    else if (totalTalkTime > 120) score += 10; // 2+ minutes

    return Math.min(100, score);
  }

  /**
   * Score based on demographics/quality
   */
  scoreDemographics(lead) {
    let score = 50;

    // +20: Valid contact info
    if (lead.phone && lead.email) {
      score += 20;
    } else if (lead.phone || lead.email) {
      score += 10;
    }

    // +15: Pre-approved or cash buyer
    if (lead.financing === 'Pre-Approved' || lead.financing === 'Cash') {
      score += 15;
    } else if (lead.financing === 'Getting Pre-Approved') {
      score += 10;
    }

    // +10: Specific area of interest
    if (lead.areasOfInterest && lead.areasOfInterest.length > 0) {
      score += 10;
    }

    // +5: Saved searches
    if (lead.savedSearches > 0) {
      score += 5;
    }

    // -10: Invalid/bad contact info
    if (lead.invalidPhone || lead.invalidEmail) {
      score -= 10;
    }

    return Math.min(100, Math.max(0, score));
  }

  /**
   * Score based on timing/recency
   */
  scoreTiming(lead, calls) {
    let score = 40;

    const leadAge = Date.now() - new Date(lead.createdAt).getTime();
    const daysOld = leadAge / (1000 * 60 * 60 * 24);

    // +30: New lead (hot)
    if (daysOld < 1) {
      score += 30;
    } else if (daysOld < 3) {
      score += 20;
    } else if (daysOld < 7) {
      score += 10;
    }

    // -20: Stale lead (>30 days)
    if (daysOld > 30) {
      score -= 20;
    }

    // +20: Recently contacted
    const lastContact = calls.length > 0 
      ? new Date(calls[0].createdAt)
      : null;
    
    if (lastContact) {
      const daysSinceContact = (Date.now() - lastContact.getTime()) / (1000 * 60 * 60 * 24);
      if (daysSinceContact < 1) {
        score += 20;
      } else if (daysSinceContact < 3) {
        score += 10;
      }
    }

    // +10: Responded within SLA
    const firstCall = calls.length > 0 
      ? new Date(calls[calls.length - 1].createdAt)
      : null;
    
    if (firstCall) {
      const responseTime = (firstCall.getTime() - new Date(lead.createdAt).getTime()) / (1000 * 60);
      if (responseTime < 30) {
        score += 10;
      }
    }

    return Math.min(100, Math.max(0, score));
  }

  /**
   * Determine priority level
   */
  determinePriority(score) {
    if (score >= 80) return 'hot';
    if (score >= 60) return 'warm';
    if (score >= 40) return 'medium';
    return 'cold';
  }

  /**
   * Identify factors that contributed to score
   */
  identifyFactors(scores, lead) {
    const factors = [];

    // Positive factors
    if (scores.source >= 80) {
      factors.push({ type: 'positive', text: `High-quality source: ${lead.source}` });
    }
    if (scores.behavior >= 80) {
      factors.push({ type: 'positive', text: 'Strong behavioral signals' });
    }
    if (scores.engagement >= 80) {
      factors.push({ type: 'positive', text: 'Highly engaged' });
    }
    if (scores.demographics >= 80) {
      factors.push({ type: 'positive', text: 'Complete contact info' });
    }
    if (scores.timing >= 80) {
      factors.push({ type: 'positive', text: 'Recent activity' });
    }

    // Negative factors
    if (scores.engagement <= 30) {
      factors.push({ type: 'negative', text: 'Low engagement' });
    }
    if (scores.timing <= 30) {
      factors.push({ type: 'negative', text: 'Stale lead' });
    }

    return factors;
  }

  /**
   * Score all leads
   */
  async scoreAllLeads(limit = 100) {
    try {
      const leads = await this.api.getLeads({ limit, stage: 'New' });
      
      log(`Scoring ${leads.length} leads...`, 'info');
      
      const scores = [];
      for (const lead of leads) {
        const score = await this.scoreLead(lead);
        scores.push(score);
      }

      // Sort by score descending
      scores.sort((a, b) => b.totalScore - a.totalScore);

      return {
        totalScored: scores.length,
        hot: scores.filter(s => s.priority === 'hot'),
        warm: scores.filter(s => s.priority === 'warm'),
        medium: scores.filter(s => s.priority === 'medium'),
        cold: scores.filter(s => s.priority === 'cold'),
        topLeads: scores.slice(0, 10)
      };
    } catch (error) {
      log(`Failed to score all leads: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get prioritized lead list for ISAs
   */
  async getPrioritizedList(isaId = null, limit = 20) {
    const scored = await this.scoreAllLeads(limit * 2);
    
    // Return hot and warm leads first
    const prioritized = [
      ...scored.hot,
      ...scored.warm,
      ...scored.medium
    ].slice(0, limit);

    return prioritized.map(s => ({
      leadId: s.leadId,
      leadName: s.leadName,
      score: s.totalScore,
      priority: s.priority,
      factors: s.factors.slice(0, 3)
    }));
  }

  /**
   * Update scoring weights
   */
  updateWeights(newWeights) {
    const total = Object.values(newWeights).reduce((sum, w) => sum + w, 0);
    if (total !== 100) {
      throw new Error('Weights must sum to 100');
    }
    this.weights = newWeights;
    log('Scoring weights updated', 'info');
  }

  /**
   * Get scoring statistics
   */
  getStats(days = 30) {
    const scores = this.storage.getSnapshots('lead_score', days);
    
    if (scores.length === 0) return { message: 'No scoring data available' };

    const totals = scores.map(s => s.data.totalScore);
    const avg = totals.reduce((sum, s) => sum + s, 0) / totals.length;

    return {
      totalScored: scores.length,
      averageScore: Math.round(avg),
      distribution: {
        hot: totals.filter(s => s >= 80).length,
        warm: totals.filter(s => s >= 60 && s < 80).length,
        medium: totals.filter(s => s >= 40 && s < 60).length,
        cold: totals.filter(s => s < 40).length
      }
    };
  }
}

module.exports = LeadScoring;
