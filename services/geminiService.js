const fs = require('fs');
const pdfParse = require('pdf-parse');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const REPORT_DISCLAIMER =
  'Informational Only: This AI-generated summary explains laboratory terminology and compares values strictly against ranges printed in your uploaded report. It is NOT a medical diagnosis. Always consult a qualified physician.';

const ASSISTANT_DISCLAIMER_EN =
  'Medical Disclaimer: I am an AI healthcare education assistant. I cannot provide medical diagnoses, prescribe medications or dosages, or advise stopping prescribed treatments. In an emergency, call local emergency services immediately.';

const ASSISTANT_DISCLAIMER_TA =
  'மருத்துவ பொறுப்புத் துறப்பு: நான் ஒரு AI சுகாதாரக் கல்வி உதவியாளர் மட்டுமே. என்னால் மருத்துவ நோய் கண்டறிதல், மருந்து அல்லது அளவு பரிந்துரை செய்தல், அல்லது பரிந்துரைக்கப்பட்ட மருந்துகளை நிறுத்த ஆலோசனை வழங்க இயலாது. அவசர நிலையில் உடனடியாக அவசர மருத்துவ சேவையை தொடர்பு கொள்ளவும்.';

const EMERGENCY_KEYWORDS = [
  'chest pain',
  'heart attack',
  'cant breathe',
  "can't breathe",
  'shortness of breath',
  'difficulty breathing',
  'stroke',
  'facial droop',
  'slurred speech',
  'severe bleeding',
  'unconscious',
  'seizure',
  'anaphylaxis',
  'suicide',
  'overdose',
  'நெஞ்சு வலி',
  'மூச்சுத் திணறல்',
  'மயக்கம்',
  'பக்கவாதம்',
  'அதிக இரத்தப்போக்கு',
];

const getGeminiModel = (systemInstruction) => {
  if (!env.geminiApiKey || env.geminiApiKey === 'your_gemini_api_key') {
    throw new AppError(
      'GEMINI_API_KEY is not configured in backend/.env. Please add a valid Google Gemini API key.',
      503
    );
  }
  const genAI = new GoogleGenerativeAI(env.geminiApiKey);
  return genAI.getGenerativeModel({
    model: env.geminiModel,
    ...(systemInstruction ? { systemInstruction } : {}),
  });
};

const extractPdfText = async (filePath) => {
  const buffer = fs.readFileSync(filePath);
  const parsed = await pdfParse(buffer);
  return (parsed.text || '').trim();
};

const analyzeMedicalReportText = async (extractedText, reportTitle = 'Medical Report') => {
  if (!extractedText || extractedText.length < 25) {
    return {
      summary:
        'The uploaded PDF contains insufficient extractable text (it may be a scanned image or blank document). Automated value extraction could not be completed reliably.',
      parameters: [],
      abnormalFindings: [],
      terminologyGuide: [],
      isReportIncomplete: true,
      completenessNote:
        'Insufficient machine-readable text found in PDF. Please upload a text-selectable lab report PDF or review the original document with your clinician.',
      disclaimer: REPORT_DISCLAIMER,
      modelUsed: 'none-insufficient-text',
      analyzedAt: new Date(),
    };
  }

  const prompt = `
You are an AI Medical Report Explanation Assistant. Analyze ONLY the provided extracted text from "${reportTitle}".

CRITICAL SAFETY & ACCURACY RULES:
1. NEVER invent, guess, or assume any test names, measured values, units, or reference ranges that do not explicitly appear in the text below.
2. Only compare a measured value against a reference range if BOTH the measured value and the reference range are explicitly supplied in the text. Otherwise set referenceRange to "Not supplied in report" and status to "undetermined".
3. Do NOT state a definitive medical diagnosis. Use plain, educational, non-diagnostic language (e.g. "flagged outside the printed reference range").
4. If the report appears truncated, missing reference ranges, or unclear, set "isReportIncomplete": true and explain why in "completenessNote".

Return ONLY valid JSON matching this exact schema:
{
  "summary": "Plain-language educational overview of what the report covers and any explicitly flagged items.",
  "parameters": [
    {
      "name": "Parameter name from report",
      "measuredValue": "Exact value from report",
      "unit": "Unit if present else empty string",
      "referenceRange": "Exact range from report or 'Not supplied in report'",
      "status": "normal | high | low | abnormal | undetermined",
      "explanation": "Simple-language explanation of what this parameter measures."
    }
  ],
  "abnormalFindings": ["List of parameters outside supplied reference ranges, or empty array"],
  "terminologyGuide": [
    {
      "term": "Medical term present in report",
      "plainExplanation": "Simple non-technical explanation"
    }
  ],
  "isReportIncomplete": false,
  "completenessNote": ""
}

EXTRACTED REPORT TEXT:
"""
${extractedText.slice(0, 28000)}
"""
`;

  const model = getGeminiModel();
  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
  });

  const rawText = result.response.text();
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new AppError('AI analyzer returned an unexpected response format.', 502);
    }
    parsed = JSON.parse(jsonMatch[0]);
  }

  return {
    summary: parsed.summary || 'Analysis completed.',
    parameters: Array.isArray(parsed.parameters) ? parsed.parameters : [],
    abnormalFindings: Array.isArray(parsed.abnormalFindings) ? parsed.abnormalFindings : [],
    terminologyGuide: Array.isArray(parsed.terminologyGuide) ? parsed.terminologyGuide : [],
    isReportIncomplete: Boolean(parsed.isReportIncomplete),
    completenessNote: parsed.completenessNote || '',
    disclaimer: REPORT_DISCLAIMER,
    modelUsed: env.geminiModel,
    analyzedAt: new Date(),
  };
};

const detectEmergencyKeywords = (text) => {
  const lower = (text || '').toLowerCase();
  return EMERGENCY_KEYWORDS.some((kw) => lower.includes(kw));
};

const chatWithHealthcareAssistant = async ({ message, history = [], language = 'en' }) => {
  const emergencyDetected = detectEmergencyKeywords(message);
  const langLabel = language === 'ta' ? 'Tamil (தமிழ்)' : 'English';
  const disclaimer = language === 'ta' ? ASSISTANT_DISCLAIMER_TA : ASSISTANT_DISCLAIMER_EN;

  const systemInstruction = `
You are MediConnect AI Healthcare Assistant.
Respond clearly and compassionately in ${langLabel}.
Strict clinical safety rules you MUST follow:
1. Provide ONLY general healthcare education, medical terminology explanations, preventive wellness guidance, and general over-the-counter/medicine class information.
2. NEVER provide definitive medical diagnoses.
3. NEVER prescribe medicines or recommend specific dosages.
4. NEVER advise stopping, skipping, or altering a prescribed medication — tell the user to consult their prescribing doctor before making changes.
5. If the user describes potential emergency symptoms (chest pain, breathing difficulty, stroke signs, severe bleeding, loss of consciousness, self-harm), IMMEDIATELY urge them to use the MediConnect Emergency SOS or call local emergency services (108 / 112 / 911).
6. Keep explanations clear, structured, and accessible to laypersons.
`;

  const model = getGeminiModel(systemInstruction);
  const formattedHistory = history.slice(-10).map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));

  const chat = model.startChat({ history: formattedHistory });
  const result = await chat.sendMessage(message);
  const replyText = result.response.text().trim();

  const emergencyBanner = emergencyDetected
    ? language === 'ta'
      ? '⚠️ அவசர எச்சரிக்கை: நீங்கள் குறிப்பிட்ட அறிகுறிகள் அவசர மருத்துவ நிலைமையாக இருக்கலாம். உடனடியாக MediConnect Emergency SOS ஐப் பயன்படுத்தவும் அல்லது 108 / 112 ஐ அழைக்கவும்.\n\n'
      : '⚠️ EMERGENCY ALERT: Your message mentions symptoms that may require urgent medical attention. Please trigger MediConnect Emergency SOS or call local emergency services (108 / 112 / 911) immediately.\n\n'
    : '';

  return {
    reply: `${emergencyBanner}${replyText}\n\n---\n${disclaimer}`,
    emergencyDetected,
    language,
  };
};

module.exports = {
  extractPdfText,
  analyzeMedicalReportText,
  chatWithHealthcareAssistant,
  REPORT_DISCLAIMER,
};
