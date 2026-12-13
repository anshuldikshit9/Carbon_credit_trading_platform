import { NextRequest, NextResponse } from 'next/server';
import Groq from 'groq-sdk';

let groqClient: Groq | null = null;

export async function POST(request: NextRequest) {
  try {
    if (groqClient === null) {
      const apiKey = process.env.GROQ_API_KEY;
      if (apiKey) groqClient = new Groq({ apiKey });
    }

    try {
      console.log('plastic-calculator: GROQ_API_KEY present?', !!process.env.GROQ_API_KEY);
      console.log('plastic-calculator: groqClient initialized?', !!groqClient);
    } catch {}

    const { query, generateReport } = await request.json();

    if (!query) {
      return NextResponse.json({ success: false, error: 'Query is required' }, { status: 400 });
    }

    if (!groqClient) {
      return NextResponse.json({
        success: true, rateLimited: true,
        data: { materialType: 'Mixed Plastics', weightKg: 1000, recycledPercent: 20, projectedSavingsKgCO2e: 800, notes: 'Fallback sample: GROQ_API_KEY not configured.' },
        message: 'AI service not configured. Showing sample calculation.'
      });
    }

    const calculationPrompt = `You are an expert in plastic waste management. Analyze this description and provide a plastic footprint calculation.

Description: "${query}"

Respond ONLY with valid JSON matching this structure:
{
  "analysisType": "business|event|product|lifestyle",
  "industry": "string", "scale": "string", "region": "string", "analysisNotes": "string",
  "plasticFootprint": {
    "totalAnnualPlastic": number_kg,
    "breakdown": { "packaging": number, "singleUse": number, "equipment": number, "promotional": number, "other": number },
    "plasticTypes": [{ "type": "string", "percentage": number, "recyclable": boolean, "biodegradable": boolean, "weight": number }]
  },
  "environmentalImpact": { "carbonEquivalent": number, "oceanPollutionRisk": "high|medium|low", "landfillContribution": number, "recyclingPotential": number, "biodegradationTime": "string" },
  "reductionOpportunities": [{ "category": "string", "action": "string", "potentialReduction": number, "difficulty": "easy|medium|hard", "costImpact": "saves|neutral|costs", "timeframe": "immediate|short_term|long_term" }],
  "alternatives": [{ "currentItem": "string", "alternative": "string", "reductionPercent": number, "costComparison": "cheaper|same|more_expensive", "availability": "widely_available|limited|emerging" }],
  "confidence": number, "explanation": "string",
  "recommendations": ["string"]
}`;

    let calculation: any;
    try {
      const chatCompletion = await groqClient.chat.completions.create({
        messages: [
          { role: 'system', content: 'You are an expert in plastic waste management. Respond ONLY with valid JSON.' },
          { role: 'user', content: calculationPrompt }
        ],
        model: 'qwen/qwen3.8-27b', temperature: 0.3, max_tokens: 2048,
      });

      let responseText = (chatCompletion.choices?.[0]?.message?.content || '').trim();
      if (responseText.startsWith('```json')) responseText = responseText.replace(/```json\n?/, '').replace(/\n?```$/, '');
      if (responseText.startsWith('```')) responseText = responseText.replace(/```\n?/, '').replace(/\n?```$/, '');
      calculation = JSON.parse(responseText);
    } catch (parseError: any) {
      console.error('Plastic AI error:', parseError?.status || parseError?.message || parseError);
      if (parseError?.status === 429 || String(parseError?.message).includes('rate_limit')) {
        return NextResponse.json({
          success: true, rateLimited: true,
          data: {
            plasticFootprint: { totalAnnualPlastic: 500, singleUsePlastic: 300, recyclablePlastic: 150, nonRecyclablePlastic: 50, microplasticImpact: 25 },
            breakdown: [{ category: 'Packaging', amount: 200, percentage: 40 }, { category: 'Single-use items', amount: 150, percentage: 30 }, { category: 'Products', amount: 100, percentage: 20 }, { category: 'Other', amount: 50, percentage: 10 }],
            confidence: 0.6, explanation: 'Sample calculation — AI rate limited. Try again shortly.',
            recommendations: ['Switch to reusable alternatives', 'Implement a plastic reduction policy', 'Partner with sustainable suppliers'],
            query, timestamp: new Date().toISOString()
          },
          message: 'AI service temporarily unavailable (rate limit). Showing sample calculation.'
        });
      }
      return NextResponse.json({ success: false, error: 'Failed to parse AI calculation. Please try rephrasing your query.' }, { status: 500 });
    }

    if (!calculation?.plasticFootprint?.totalAnnualPlastic) {
      return NextResponse.json({ success: false, error: 'AI calculation incomplete. Please provide more details.' }, { status: 400 });
    }

    let reportContent: string | null = null;
    if (generateReport) {
      try {
        const reportResult = await groqClient.chat.completions.create({
          messages: [
            { role: 'system', content: 'Create a professional HTML report for plastic footprint assessment.' },
            { role: 'user', content: `Generate a comprehensive plastic footprint report in HTML format based on:\n${JSON.stringify(calculation, null, 2)}\nOriginal Query: "${query}"` }
          ],
          model: 'qwen/qwen3.8-27b', temperature: 0.3, max_tokens: 4096,
        });
        reportContent = reportResult.choices?.[0]?.message?.content || null;
      } catch (reportError) {
        console.error('Report generation error:', (reportError as any)?.message || reportError);
      }
    }

    return NextResponse.json({
      success: true,
      data: { ...calculation, query, timestamp: new Date().toISOString(), reportContent }
    });
  } catch (error) {
    console.error('Plastic Calculator error:', (error as any)?.status || (error as any)?.message || error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
