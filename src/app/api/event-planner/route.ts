import { NextRequest, NextResponse } from 'next/server';
import Groq from 'groq-sdk';

let groqClient: Groq | null = null;

export async function POST(request: NextRequest) {
  try {
    const { eventType, attendees, duration, venue, budget, sustainabilityGoals, description } = await request.json();

    if (!eventType || !attendees || !duration) {
      return NextResponse.json({ error: 'Missing required fields: eventType, attendees, duration' }, { status: 400 });
    }

    const prompt = `You are an expert sustainable event planner. Analyze the following event and provide sustainability recommendations.

EVENT DETAILS:
- Type: ${eventType}
- Attendees: ${attendees}
- Duration: ${duration} days
- Venue: ${venue || 'Not specified'}
- Budget: ${budget || 'Not specified'}
- Sustainability Goals: ${sustainabilityGoals || 'General environmental consciousness'}
- Description: ${description || 'Standard event'}

Respond ONLY with valid JSON:
{
  "eventAnalysis": { "estimatedCarbonFootprint": "X kg CO2", "wasteGeneration": "X kg", "energyConsumption": "X kWh", "waterUsage": "X liters" },
  "sustainabilityRecommendations": [{ "category": "string", "priority": "high|medium|low", "recommendation": "string", "carbonReduction": "string", "costImpact": "string", "implementation": "string", "difficulty": "easy|medium|hard" }],
  "venueRecommendations": { "sustainableFeatures": ["string"], "energyEfficiency": "string", "accessibility": "string" },
  "cateringPlan": { "sustainableOptions": ["string"], "localSourcing": "string", "wasteReduction": "string", "estimatedReduction": "string" },
  "transportationPlan": { "publicTransit": "string", "carpooling": "string", "carbonOffset": "string", "estimatedReduction": "string" },
  "wasteManagement": { "recyclingStations": "string", "composting": "string", "digitalAlternatives": "string", "zeroWasteGoal": "string" },
  "budgetOptimization": { "costSavings": "string", "sustainableInvestments": "string", "totalBudgetImpact": "string", "roi": "string" },
  "actionPlan": { "immediate": ["string"], "shortTerm": ["string"], "longTerm": ["string"] },
  "certificationOpportunities": ["string"],
  "impactMetrics": { "carbonFootprintReduction": "string", "wasteReduction": "string", "costSavings": "string", "sustainabilityScore": "string" }
}`;

    let analysisData;
    try {
      const apiKey = process.env.GROQ_API_KEY;
      if (groqClient === null) {
        if (apiKey) groqClient = new Groq({ apiKey });
      }

      try {
        console.log('event-planner: GROQ_API_KEY present?', !!process.env.GROQ_API_KEY);
        console.log('event-planner: groqClient initialized?', !!groqClient);
      } catch (e) {}

      if (!groqClient) {
        throw new Error('GROQ_API_KEY not available; using fallback analysis');
      }

      const chatCompletion = await groqClient.chat.completions.create({
        messages: [
          { role: 'system', content: 'You are an expert sustainable event planner. Respond ONLY with valid JSON.' },
          { role: 'user', content: prompt }
        ],
        model: 'qwen/qwen3.8-27b', temperature: 0.3, max_tokens: 2048,
      });

      const responseText = chatCompletion.choices?.[0]?.message?.content || '';
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No valid JSON found in AI response');
      analysisData = JSON.parse(jsonMatch[0]);

    } catch (error: any) {
      console.error('Event planner AI error:', error?.status || error?.message || error);

      // Fallback response
      analysisData = {
        eventAnalysis: {
          estimatedCarbonFootprint: `${attendees * 10} kg CO2`,
          wasteGeneration: `${attendees * 2} kg`,
          energyConsumption: `${attendees * 5} kWh`,
          waterUsage: `${attendees * 50} liters`
        },
        sustainabilityRecommendations: [
          { category: "Catering", priority: "high", recommendation: "Choose local, seasonal, plant-based menu options", carbonReduction: `${attendees * 3} kg CO2`, costImpact: "5-10% increase", implementation: "Work with caterer to source locally", difficulty: "easy" },
          { category: "Waste Management", priority: "high", recommendation: "Set up comprehensive recycling and composting stations", carbonReduction: `${attendees * 1.5} kg CO2`, costImpact: "Minimal", implementation: "Partner with waste management company", difficulty: "easy" }
        ],
        venueRecommendations: { sustainableFeatures: ["Green building certification", "Energy-efficient HVAC"], energyEfficiency: "Choose LEED-certified venues", accessibility: "Ensure public transit access" },
        cateringPlan: { sustainableOptions: ["Vegetarian options", "Local produce"], localSourcing: "Partner with local farms", wasteReduction: "Use reusable dishware", estimatedReduction: "50% waste reduction" },
        transportationPlan: { publicTransit: "Provide transit passes or information", carpooling: "Set up carpool coordination", carbonOffset: "Calculate and offset travel emissions", estimatedReduction: `${attendees * 2} kg CO2` },
        wasteManagement: { recyclingStations: "Place at high-traffic areas", composting: "Separate organic waste", digitalAlternatives: "Use digital tickets and programs", zeroWasteGoal: "Achievable with planning" },
        budgetOptimization: { costSavings: "Reduced waste disposal fees", sustainableInvestments: "Long-term cost savings", totalBudgetImpact: "0-5% increase" },
        actionPlan: { immediate: ["Audit current waste", "Switch to digital materials"], shortTerm: ["Source local caterers", "Set up recycling"], longTerm: ["Achieve zero waste certification"] },
        certificationOpportunities: ["ISO 20121", "Green Event Certificate"],
        impactMetrics: { carbonFootprintReduction: "30-50%", wasteReduction: "40-60%", costSavings: "5-15%", sustainabilityScore: "75/100" }
      };
    }

    // Generate report HTML
    const reportHtml = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Sustainable Event Planning Report - ${eventType}</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #333; max-width: 800px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #059669, #10b981); color: white; padding: 30px; border-radius: 10px; text-align: center; margin-bottom: 30px; }
        .section { margin-bottom: 30px; background: #f8fafc; padding: 20px; border-radius: 8px; border-left: 4px solid #10b981; }
        .metric { display: inline-block; background: white; padding: 15px; margin: 5px; border-radius: 6px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .recommendation { background: white; padding: 15px; margin: 10px 0; border-radius: 6px; border-left: 3px solid #10b981; }
        .priority-high { border-left-color: #dc2626; }
        .priority-medium { border-left-color: #f59e0b; }
        .priority-low { border-left-color: #10b981; }
        .footer { text-align: center; margin-top: 40px; color: #6b7280; }
        h1, h2, h3 { color: #1f2937; }
        .impact-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; }
    </style>
</head>
<body>
    <div class="header">
        <h1>🌱 Sustainable Event Planning Report</h1>
        <p><strong>${eventType}</strong> • ${attendees} attendees • ${duration} days</p>
        <p>Generated on ${new Date().toLocaleDateString()}</p>
    </div>
    <div class="section">
        <h2>📊 Event Impact Analysis</h2>
        <div class="impact-grid">
            <div class="metric"><strong>Carbon Footprint</strong><br>${analysisData.eventAnalysis.estimatedCarbonFootprint}</div>
            <div class="metric"><strong>Waste Generation</strong><br>${analysisData.eventAnalysis.wasteGeneration}</div>
            <div class="metric"><strong>Energy Consumption</strong><br>${analysisData.eventAnalysis.energyConsumption}</div>
            <div class="metric"><strong>Water Usage</strong><br>${analysisData.eventAnalysis.waterUsage}</div>
        </div>
    </div>
    <div class="section">
        <h2>💡 Sustainability Recommendations</h2>
        ${analysisData.sustainabilityRecommendations.map((rec: any) => `
            <div class="recommendation priority-${rec.priority}">
                <h3>${rec.category} (${rec.priority.toUpperCase()} Priority)</h3>
                <p><strong>Recommendation:</strong> ${rec.recommendation}</p>
                <p><strong>Carbon Reduction:</strong> ${rec.carbonReduction}</p>
                <p><strong>Cost Impact:</strong> ${rec.costImpact}</p>
                <p><strong>Implementation:</strong> ${rec.implementation}</p>
                <p><strong>Difficulty:</strong> ${rec.difficulty}</p>
            </div>
        `).join('')}
    </div>
    <div class="section">
        <h2>🍽️ Catering Plan</h2>
        <p><strong>Sustainable Options:</strong> ${analysisData.cateringPlan.sustainableOptions.join(', ')}</p>
        <p><strong>Local Sourcing:</strong> ${analysisData.cateringPlan.localSourcing}</p>
        <p><strong>Waste Reduction:</strong> ${analysisData.cateringPlan.wasteReduction}</p>
        <p><strong>Estimated Reduction:</strong> ${analysisData.cateringPlan.estimatedReduction}</p>
    </div>
    <div class="section">
        <h2>🚗 Transportation Plan</h2>
        <p><strong>Public Transit:</strong> ${analysisData.transportationPlan.publicTransit}</p>
        <p><strong>Carpooling:</strong> ${analysisData.transportationPlan.carpooling}</p>
        <p><strong>Carbon Offset:</strong> ${analysisData.transportationPlan.carbonOffset}</p>
        <p><strong>Estimated Reduction:</strong> ${analysisData.transportationPlan.estimatedReduction}</p>
    </div>
    <div class="section">
        <h2>♻️ Waste Management</h2>
        <p><strong>Recycling Stations:</strong> ${analysisData.wasteManagement.recyclingStations}</p>
        <p><strong>Composting:</strong> ${analysisData.wasteManagement.composting}</p>
        <p><strong>Digital Alternatives:</strong> ${analysisData.wasteManagement.digitalAlternatives}</p>
        <p><strong>Zero Waste Goal:</strong> ${analysisData.wasteManagement.zeroWasteGoal}</p>
    </div>
    <div class="section">
        <h2>📈 Expected Impact</h2>
        <div class="impact-grid">
            <div class="metric"><strong>Carbon Reduction</strong><br>${analysisData.impactMetrics.carbonFootprintReduction}</div>
            <div class="metric"><strong>Waste Reduction</strong><br>${analysisData.impactMetrics.wasteReduction}</div>
            <div class="metric"><strong>Cost Savings</strong><br>${analysisData.impactMetrics.costSavings}</div>
            <div class="metric"><strong>Sustainability Score</strong><br>${analysisData.impactMetrics.sustainabilityScore}</div>
        </div>
    </div>
    <div class="section">
        <h2>📋 Action Plan</h2>
        <h3>Immediate Actions</h3>
        <ul>${analysisData.actionPlan.immediate.map((action: any) => `<li>${action}</li>`).join('')}</ul>
        <h3>Short-term Actions</h3>
        <ul>${analysisData.actionPlan.shortTerm.map((action: any) => `<li>${action}</li>`).join('')}</ul>
        <h3>Long-term Actions</h3>
        <ul>${analysisData.actionPlan.longTerm.map((action: any) => `<li>${action}</li>`).join('')}</ul>
    </div>
    <div class="footer">
        <p>🌍 Generated by CarbonX AI Event Planner</p>
        <p>Helping create sustainable events that protect our planet</p>
    </div>
</body>
</html>`;

    return NextResponse.json({ analysis: analysisData, report: reportHtml, success: true });

  } catch (error) {
    console.error('Error in event planning analysis:', error);
    return NextResponse.json({ error: 'Failed to generate event analysis', details: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}
