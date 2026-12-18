import { GoogleGenAI } from '@google/genai';

const hasGeminiKey = () => {
  const key = process.env['GEMINI_API_KEY']?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
};

function getGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env['GEMINI_API_KEY'],
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function calculateEmiSnippet(principal: number, rate: number, months: number) {
  const r = rate / 12 / 100;
  const f = Math.pow(1 + r, months);
  const emi = Math.round((principal * r * f) / (f - 1));
  const total = emi * months;
  const interest = total - principal;
  return { emi, total, interest };
}

interface LocalTopic {
  keywords: string[];
  en: string;
  te: string;
}

const LOCAL_KB: LocalTopic[] = [
  {
    keywords: ['emi', 'installment', 'calculate', 'monthly payment', 'వాయిదా'],
    en:
      'EMI (Equated Monthly Installment) is the fixed amount you pay every month toward principal and interest.\n\n' +
      'Formula: EMI = [P × R × (1+R)^N] / [(1+R)^N − 1], where P is loan amount, R is monthly interest rate (annual rate ÷ 12 ÷ 100), and N is tenure in months.\n\n' +
      'Example: For ₹2,00,000 at 10% p.a. for 24 months → R = 0.00833 → EMI ≈ ₹9,229/month. Total payable: ₹2,21,496 (total interest: ₹21,496).',
    te:
      'EMI (సమాన నెలవారీ వాయిదా) అంటే ప్రతి నెలా మీరు అసలు మరియు వడ్డీ కోసం చెల్లించే స్థిర మొత్తం.\n\n' +
      'సూత్రం: EMI = [P × R × (1+R)^N] / [(1+R)^N − 1]. ఇక్కడ P = రుణ మొత్తం, R = నెలవారీ వడ్డీ రేటు (వార్షిక రేటు ÷ 12 ÷ 100), N = నెలల సంఖ్య.\n\n' +
      'ఉదాహరణ: ₹2,00,000 రుణం, 10% వార్షిక వడ్డీ, 24 నెలలు → నెలవారీ EMI ≈ ₹9,229. మొత్తం చెల్లింపు: ₹2,21,496 (వడ్డీ: ₹21,496).',
  },
  {
    keywords: ['education', 'student', 'business', 'personal', 'home', 'medical', 'agriculture', 'vehicle', 'loan type', 'రుణ రకాలు'],
    en:
      'TrustLend supports 7 structured loan categories:\n' +
      '1. Education Loan (tuition & hostel fees, typically 8.5%–10.5%)\n' +
      '2. Business Loan (working capital & equipment, 10.5%–14.5%)\n' +
      '3. Personal Loan (unsecured personal needs, 11%–16%)\n' +
      '4. Home Loan (housing purchase/renovation, 8.25%–10.25%)\n' +
      '5. Medical/Emergency Loan (urgent healthcare, 9%–12.5%)\n' +
      '6. Agriculture Loan (crop, irrigation & farm inputs, 7.5%–9.5%)\n' +
      '7. Vehicle Loan (two-wheeler or four-wheeler, 9%–12%).',
    te:
      'TrustLend లో 7 రకాల రుణాలు అందుబాటులో ఉన్నాయి:\n' +
      '1. విద్యా రుణం (Education Loan) — ఫీజులు, హాస్టల్ ఖర్చులు (8.5%–10.5%)\n' +
      '2. వ్యాపార రుణం (Business Loan) — వ్యాపార విస్తరణ (10.5%–14.5%)\n' +
      '3. వ్యక్తిగత రుణం (Personal Loan) — వ్యక్తిగత అవసరాలు (11%–16%)\n' +
      '4. గృహ రుణం (Home Loan) — ఇల్లు కొనుగోలు/మరమ్మతులు (8.25%–10.25%)\n' +
      '5. వైద్య రుణం (Medical/Emergency) — అత్యవసర వైద్య ఖర్చులు (9%–12.5%)\n' +
      '6. వ్యవసాయ రుణం (Agriculture Loan) — పంట, సాగునీటి అవసరాలు (7.5%–9.5%)\n' +
      '7. వాహన రుణం (Vehicle Loan) — ద్విచక్ర/నాలుగు చక్రాల వాహనం (9%–12%).',
  },
  {
    keywords: ['credit risk', 'score', 'shap', 'explainable', 'dti', 'debt to income', 'రిస్క్'],
    en:
      'Credit risk estimates the likelihood that a borrower might miss future repayments. TrustLend keeps credit risk strictly separate from fraud checks and excludes protected characteristics (such as gender, age, caste, or religion).\n\n' +
      'Key drivers include Debt-to-Income ratio (keep total monthly EMIs under 40% of income), monthly expenses, existing debt, employment duration, and repayment history. Our Explainable AI page uses exact linear SHAP values so you can see how each factor moves your risk score up or down.',
    te:
      'క్రెడిట్ రిస్క్ అంటే భవిష్యత్తులో వాయిదాలు తప్పిపోయే అవకాశాన్ని అంచనా వేయడం. TrustLend క్రెడిట్ రిస్క్‌ను మోసం తనిఖీల నుండి పూర్తిగా వేరుగా ఉంచుతుంది మరియు లింగం, వయస్సు, కులం, మతం వంటి అంశాలను అస్సలు ఉపయోగించదు.\n\n' +
      'ప్రధాన అంశాలు: అప్పు-ఆదాయ నిష్పత్తి (మొత్తం EMIలు ఆదాయంలో 40% లోపు ఉండాలి), నెలవారీ ఖర్చులు, ప్రస్తుత అప్పులు, ఉద్యోగ కాలపరిమితి మరియు చెల్లింపు చరిత్ర.',
  },
  {
    keywords: ['document', 'kyc', 'aadhaar', 'pan', 'upload', 'ipfs', 'పత్రాలు'],
    en:
      'Document requirements depend on the loan type—you do not need to upload every identity proof for every loan.\n\n' +
      'Typical files: accepted identity reference (synthetic ID for hackathon demo), income proof (salary slip / bank summary), employment proof or confirmation letter (when applicable), and purpose documents (e.g., admission letter for Education Loan or registration certificate for Business Loan).\n\n' +
      'Supported formats: PDF, JPG, JPEG, PNG. Every uploaded file is hashed with SHA-256 and encrypted with AES-256-GCM before vault storage or optional IPFS pinning.',
    te:
      'అవసరమైన పత్రాలు మీరు ఎంచుకున్న రుణ రకాన్ని బట్టి మారుతాయి — ప్రతి దరఖాస్తుకు అన్ని గుర్తింపు కార్డులు అవసరం లేదు.\n\n' +
      'సాధారణ పత్రాలు: గుర్తింపు పత్రం (డెమో కోసం సింథటిక్ ID), ఆదాయ రుజువు, ఉద్యోగ నిర్ధారణ పత్రం (అవసరమైతే), మరియు ఉద్దేశ్య పత్రం (ఉదా: విద్యా రుణానికి అడ్మిషన్ లెటర్).\n\n' +
      'అనుమతించిన ఫార్మాట్లు: PDF, JPG, JPEG, PNG. ప్రతి ఫైల్ AES-256-GCM తో ఎన్‌క్రిప్ట్ చేయబడి భద్రపరచబడుతుంది.',
  },
  {
    keywords: ['interest', 'rate', 'tenure', 'eligibility', 'planning', 'repayment', 'వడ్డీ'],
    en:
      'Smart repayment & eligibility checklist:\n' +
      '1. Keep total monthly EMIs ≤ 40% of net monthly income.\n' +
      '2. Maintain an emergency buffer of 3–6 months of expenses before borrowing.\n' +
      '3. Shorter tenure means higher EMI but much lower total interest; longer tenure eases monthly cash flow but costs more overall.\n' +
      '4. Always pay on or before the due date to preserve your repayment history score and avoid overdue status.',
    te:
      'స్మార్ట్ రుణ ప్రణాళిక సూచనలు:\n' +
      '1. మీ మొత్తం నెలవారీ EMIలు నికర ఆదాయంలో 40% లోపు ఉండేలా చూసుకోండి.\n' +
      '2. రుణం తీసుకునే ముందు కనీసం 3–6 నెలల అత్యవసర నిధిని ఉంచుకోండి.\n' +
      '3. తక్కువ కాలపరిమితిలో EMI ఎక్కువైనా మొత్తం వడ్డీ తగ్గుతుంది; ఎక్కువ కాలపరిమితిలో నెలవారీ భారం తగ్గుతుంది.\n' +
      '4. గడువు తేదీకి ముందే చెల్లింపులు జరిపి మీ చెల్లింపు చరిత్రను బలంగా ఉంచుకోండి.',
  },
];

export async function askAiTutor(params: {
  question: string;
  language: 'en' | 'te' | 'bilingual';
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<{ answer: string; source: 'gemini_api' | 'local_knowledge_base'; sourceLabel: string }> {
  const q = params.question.trim();

  if (hasGeminiKey()) {
    try {
      const ai = getGeminiClient();
      const langDirective =
        params.language === 'te'
          ? 'Respond clearly in simple, natural Telugu (with key financial terms like EMI, DTI, APR in parentheses).'
          : params.language === 'en'
            ? 'Respond clearly in plain, accessible English.'
            : 'Provide two clearly labelled sections: first **English**, then **తెలుగు (Telugu)**, keeping both clear and concise.';

      const systemInstruction =
        'You are the TrustLend Financial Literacy & Smart Lending Tutor built for students and everyday borrowers. ' +
        'Cover loan types, EMI calculations with step-by-step math in Indian Rupees (₹), interest rates, repayment, ' +
        'credit risk vs fraud checks, explainable AI (SHAP), eligibility, financial planning, and required documents. ' +
        'Remind users when relevant that TrustLend uses simulated funds and synthetic demo identities, and never makes silent automated final lending decisions. ' +
        langDirective +
        ' Keep responses structured, accurate, and around 120–260 words.';

      const historyText = (params.history ?? [])
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'User' : 'Tutor'}: ${m.text}`)
        .join('\n');

      const prompt = historyText ? `${historyText}\nUser: ${q}` : q;

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (text) {
        return {
          answer: text,
          source: 'gemini_api',
          sourceLabel: 'Live AI Tutor (Configured AI Provider)',
        };
      }
    } catch (err) {
      console.error('Gemini Tutor request failed; falling back to clearly labelled local educational KB:', err);
    }
  }

  // Clearly labelled local educational knowledge base (with real dynamic EMI calculation if numbers are present)
  const lower = q.toLowerCase();
  const nums = q.replace(/,/g, '').match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  let dynamicCalcEn = '';
  let dynamicCalcTe = '';

  if (nums.length >= 2 && (lower.includes('emi') || lower.includes('loan') || lower.includes('₹') || lower.includes('rs'))) {
    const principal = nums.find((n) => n >= 1000) ?? 100000;
    const rate = nums.find((n) => n > 1 && n < 35 && n !== principal) ?? 10;
    const months = nums.find((n) => n >= 3 && n <= 360 && n !== principal && n !== rate) ?? 24;
    const res = calculateEmiSnippet(principal, rate, months);
    dynamicCalcEn = `\n\nCalculated Estimate (₹${principal.toLocaleString('en-IN')} @ ${rate}% for ${months} months): EMI = ₹${res.emi.toLocaleString('en-IN')}/mo · Total Interest = ₹${res.interest.toLocaleString('en-IN')} · Total Payable = ₹${res.total.toLocaleString('en-IN')}.`;
    dynamicCalcTe = `\n\nలెక్కించిన అంచనా (₹${principal.toLocaleString('en-IN')} @ ${rate}% ${months} నెలలు): నెలవారీ EMI = ₹${res.emi.toLocaleString('en-IN')} · మొత్తం వడ్డీ = ₹${res.interest.toLocaleString('en-IN')} · మొత్తం చెల్లింపు = ₹${res.total.toLocaleString('en-IN')}.`;
  }

  const matched =
    LOCAL_KB.find((t) => t.keywords.some((kw) => lower.includes(kw))) ??
    LOCAL_KB[0];

  let answer = '';
  if (params.language === 'en') {
    answer = `${matched.en}${dynamicCalcEn}`;
  } else if (params.language === 'te') {
    answer = `${matched.te}${dynamicCalcTe}`;
  } else {
    answer = `**English**\n${matched.en}${dynamicCalcEn}\n\n**తెలుగు (Telugu)**\n${matched.te}${dynamicCalcTe}`;
  }

  return {
    answer,
    source: 'local_knowledge_base',
    sourceLabel: 'Local Educational Knowledge Base (Offline Mode)',
  };
}
