import modelArtifact from './ml/credit_risk_model.json';

interface TrainedModel {
  model_name: string;
  model_version: string;
  training_runtime: string;
  trained_at: string;
  dataset: Record<string, unknown>;
  features: string[];
  scaler_mean: number[];
  scaler_std: number[];
  weights: number[];
  bias: number;
  global_feature_importance: Record<string, number>;
  explainability_method: string;
  metrics: {
    threshold: number;
    test_samples: number;
    accuracy: number;
    precision: number;
    recall: number;
    f1_score: number;
    roc_auc: number;
    confusion_matrix: {
      true_negative: number;
      false_positive: number;
      false_negative: number;
      true_positive: number;
    };
  };
}

const MODEL = modelArtifact as TrainedModel;

const FEATURE_META: Record<
  string,
  { label: string; labelTe: string; unit: string; positiveEn: string; positiveTe: string; negativeEn: string; negativeTe: string }
> = {
  monthly_income: {
    label: 'Monthly Income',
    labelTe: 'నెలవారీ ఆదాయం',
    unit: 'INR',
    positiveEn: 'Steady monthly income supports consistent installment capacity.',
    positiveTe: 'స్థిరమైన నెలవారీ ఆదాయం క్రమమైన వాయిదా చెల్లింపు సామర్థ్యాన్ని బలపరుస్తుంది.',
    negativeEn: 'Lower monthly income relative to portfolio averages narrows safety margin.',
    negativeTe: 'సగటుతో పోలిస్తే తక్కువ నెలవారీ ఆదాయం భద్రతా మార్జిన్‌ను తగ్గిస్తుంది.',
  },
  monthly_expenses: {
    label: 'Monthly Expenses',
    labelTe: 'నెలవారీ ఖర్చులు',
    unit: 'INR',
    positiveEn: 'Controlled household expenses preserve healthy disposable surplus.',
    positiveTe: 'నియంత్రిత నెలవారీ ఖర్చులు మంచి మిగులు ఆదాయాన్ని కాపాడుతున్నాయి.',
    negativeEn: 'Elevated monthly expenses reduce room for EMI servicing.',
    negativeTe: 'అధిక నెలవారీ ఖర్చులు EMI చెల్లింపుకు మిగిలే మొత్తాన్ని తగ్గిస్తున్నాయి.',
  },
  existing_debt: {
    label: 'Existing Debt',
    labelTe: 'ప్రస్తుత అప్పులు',
    unit: 'INR',
    positiveEn: 'Low existing debt burden limits competing repayment obligations.',
    positiveTe: 'తక్కువ ప్రస్తుత అప్పులు అదనపు చెల్లింపు ఒత్తిడిని తగ్గిస్తాయి.',
    negativeEn: 'Substantial existing debt increases total household leverage.',
    negativeTe: 'ఎక్కువ ప్రస్తుత అప్పులు మొత్తం రుణ భారాన్ని పెంచుతున్నాయి.',
  },
  debt_to_income_ratio: {
    label: 'Debt-to-Income Ratio',
    labelTe: 'అప్పు-ఆదాయ నిష్పత్తి (DTI)',
    unit: 'ratio',
    positiveEn: 'Debt-to-income ratio stays within a comfortable repayment threshold.',
    positiveTe: 'అప్పు-ఆదాయ నిష్పత్తి సౌకర్యవంతమైన చెల్లింపు పరిమితిలోనే ఉంది.',
    negativeEn: 'High debt-to-income ratio signals tight monthly repayment capacity.',
    negativeTe: 'అధిక అప్పు-ఆదాయ నిష్పత్తి నెలవారీ చెల్లింపు ఒత్తిడిని సూచిస్తుంది.',
  },
  employment_duration_months: {
    label: 'Employment Duration',
    labelTe: 'ఉద్యోగ కాలపరిమితి',
    unit: 'months',
    positiveEn: 'Longer continuous employment tenure reflects stable income continuity.',
    positiveTe: 'దీర్ఘకాలిక నిరంతర ఉద్యోగ అనుభవం ఆదాయ స్థిరత్వాన్ని చూపుతుంది.',
    negativeEn: 'Shorter employment duration adds mild income-stability uncertainty.',
    negativeTe: 'తక్కువ ఉద్యోగ కాలపరిమితి ఆదాయ స్థిరత్వంపై కొంత అనిశ్చితిని చూపుతుంది.',
  },
  repayment_history_score: {
    label: 'Repayment History Score',
    labelTe: 'తిరిగి చెల్లింపు చరిత్ర స్కోర్',
    unit: 'score',
    positiveEn: 'Strong repayment history demonstrates reliable past fulfillment.',
    positiveTe: 'బలమైన తిరిగి చెల్లింపు చరిత్ర నమ్మకమైన చెల్లింపు అలవాటును చూపుతుంది.',
    negativeEn: 'Weaker historical repayment score raises caution for new credit.',
    negativeTe: 'తక్కువ తిరిగి చెల్లింపు చరిత్ర కొత్త రుణంపై జాగ్రత్త అవసరం అని సూచిస్తుంది.',
  },
  missed_payments: {
    label: 'Missed Payments',
    labelTe: 'తప్పిపోయిన చెల్లింపులు',
    unit: 'count',
    positiveEn: 'Minimal or zero missed payments lower estimated default probability.',
    positiveTe: 'తప్పిపోయిన చెల్లింపులు లేకపోవడం లేదా తక్కువగా ఉండటం రిస్క్‌ను తగ్గిస్తుంది.',
    negativeEn: 'Prior missed payments significantly increase modeled credit risk.',
    negativeTe: 'గతంలో తప్పిపోయిన చెల్లింపులు క్రెడిట్ రిస్క్‌ను గణనీయంగా పెంచుతున్నాయి.',
  },
  requested_loan_amount: {
    label: 'Requested Loan Amount',
    labelTe: 'కోరిన రుణ మొత్తం',
    unit: 'INR',
    positiveEn: 'Requested loan size is proportional to applicant earnings.',
    positiveTe: 'కోరిన రుణ మొత్తం దరఖాస్తుదారుడి ఆదాయానికి తగినట్లుగా ఉంది.',
    negativeEn: 'Large requested principal increases overall exposure and interest cost.',
    negativeTe: 'పెద్ద రుణ మొత్తం మొత్తం బాధ్యతను మరియు వడ్డీ భారాన్ని పెంచుతుంది.',
  },
  loan_tenure_months: {
    label: 'Repayment Tenure',
    labelTe: 'చెల్లింపు కాలపరిమితి',
    unit: 'months',
    positiveEn: 'Selected repayment tenure balances monthly EMI affordability.',
    positiveTe: 'ఎంచుకున్న కాలపరిమితి నెలవారీ EMI ని సులభంగా చెల్లించేలా సమతుల్యం చేస్తుంది.',
    negativeEn: 'Shorter tenure raises monthly installment pressure.',
    negativeTe: 'తక్కువ కాలపరిమితి నెలవారీ వాయిదా మొత్తాన్ని పెంచుతుంది.',
  },
};

function sigmoid(z: number): number {
  if (z >= 0) {
    return 1 / (1 + Math.exp(-Math.min(z, 60)));
  }
  const ez = Math.exp(Math.max(z, -60));
  return ez / (1 + ez);
}

export function getModelMetadata() {
  return {
    modelName: MODEL.model_name,
    modelVersion: MODEL.model_version,
    trainingRuntime: MODEL.training_runtime,
    trainedAt: MODEL.trained_at,
    dataset: MODEL.dataset,
    features: MODEL.features,
    globalFeatureImportance: MODEL.global_feature_importance,
    explainabilityMethod: MODEL.explainability_method,
    metrics: MODEL.metrics,
  };
}

export interface CreditInput {
  monthlyIncome: number;
  monthlyExpenses: number;
  existingDebt: number;
  employmentDurationMonths: number;
  repaymentHistoryScore: number;
  missedPayments: number;
  requestedLoanAmount: number;
  loanTenureMonths: number;
  benchmarkRatePct?: number;
}

export function runCreditRiskPrediction(input: CreditInput) {
  const income = Math.max(1, Number(input.monthlyIncome));
  const expenses = Math.max(0, Number(input.monthlyExpenses));
  const existingDebt = Math.max(0, Number(input.existingDebt));
  const tenure = Math.max(3, Math.round(Number(input.loanTenureMonths)));
  const amount = Math.max(1000, Number(input.requestedLoanAmount));
  const empMonths = Math.max(0, Number(input.employmentDurationMonths));
  const historyScore = Math.min(100, Math.max(0, Number(input.repaymentHistoryScore)));
  const missed = Math.max(0, Math.round(Number(input.missedPayments)));
  const ratePct = input.benchmarkRatePct ?? 10.5;

  const r = ratePct / 12 / 100;
  const factor = Math.pow(1 + r, tenure);
  const estimatedEmi = (amount * r * factor) / (factor - 1);
  const existingMonthlyObligation = existingDebt * 0.028;
  const dti = Math.min(2.5, (existingMonthlyObligation + estimatedEmi) / income);
  const disposableBeforeNewLoan = Math.max(0, income - expenses - existingMonthlyObligation);
  const maxSafeEmi = Math.round(Math.min(disposableBeforeNewLoan * 0.65, income * 0.45));

  const featureMap: Record<string, number> = {
    monthly_income: income,
    monthly_expenses: expenses,
    existing_debt: existingDebt,
    debt_to_income_ratio: Number(dti.toFixed(4)),
    employment_duration_months: empMonths,
    repayment_history_score: historyScore,
    missed_payments: missed,
    requested_loan_amount: amount,
    loan_tenure_months: tenure,
  };

  // Exact Linear SHAP in log-odds space: phi_i = w_i * (x_i - mu_i) / sigma_i
  // Note: positive phi increases default probability (negative risk factor for borrower)
  let logit = MODEL.bias;
  const shapContributions = MODEL.features.map((feat, idx) => {
    const val = featureMap[feat];
    const z = (val - MODEL.scaler_mean[idx]) / MODEL.scaler_std[idx];
    const phi = MODEL.weights[idx] * z;
    logit += phi;
    const meta = FEATURE_META[feat];
    return {
      feature: feat,
      label: meta.label,
      labelTe: meta.labelTe,
      value: val,
      standardizedValue: Number(z.toFixed(4)),
      shapValue: Number(phi.toFixed(4)),
      impact: phi <= 0 ? ('positive' as const) : ('negative' as const),
    };
  });

  const defaultProbability = Number(sigmoid(logit).toFixed(5));
  // Calibrated 300–900 credit score scale mapped smoothly from survival probability
  const creditScore = Math.round(Math.max(300, Math.min(900, 900 - defaultProbability * 600)));

  let riskCategory: 'Low Risk' | 'Moderate Risk' | 'High Risk' = 'Moderate Risk';
  let recommendedRateBand = '10.25% – 12.00% p.a.';
  if (defaultProbability < 0.30) {
    riskCategory = 'Low Risk';
    recommendedRateBand = '8.50% – 10.25% p.a.';
  } else if (defaultProbability >= 0.58) {
    riskCategory = 'High Risk';
    recommendedRateBand = '12.50% – 15.50% p.a. (Enhanced Review)';
  }

  const sortedByAbs = [...shapContributions].sort((a, b) => Math.abs(b.shapValue) - Math.abs(a.shapValue));
  const positiveFactors = sortedByAbs
    .filter((s) => s.impact === 'positive')
    .slice(0, 4)
    .map((s) => ({
      feature: s.feature,
      label: s.label,
      shapValue: s.shapValue,
      en: FEATURE_META[s.feature].positiveEn,
      te: FEATURE_META[s.feature].positiveTe,
    }));

  const negativeFactors = sortedByAbs
    .filter((s) => s.impact === 'negative')
    .slice(0, 4)
    .map((s) => ({
      feature: s.feature,
      label: s.label,
      shapValue: s.shapValue,
      en: FEATURE_META[s.feature].negativeEn,
      te: FEATURE_META[s.feature].negativeTe,
    }));

  const dtiPct = Math.round(dti * 100);
  const emiStr = `₹${Math.round(estimatedEmi).toLocaleString('en-IN')}`;
  const safeStr = `₹${Math.round(maxSafeEmi).toLocaleString('en-IN')}`;
  const probPct = (defaultProbability * 100).toFixed(1);

  const explanationEn =
    `Based on our trained L2-regularized Logistic Regression model (excluding all protected attributes), ` +
    `this application is categorized as ${riskCategory} with an estimated default probability of ${probPct}% ` +
    `and an indicative score of ${creditScore}/900. The projected monthly EMI is ${emiStr} against an estimated ` +
    `safe EMI capacity of ${safeStr} (debt-to-income ratio: ${dtiPct}%). This assessment assists the lender and ` +
    `never serves as an automated final lending decision.`;

  const riskTe =
    riskCategory === 'Low Risk'
      ? 'తక్కువ రిస్క్ (Low Risk)'
      : riskCategory === 'Moderate Risk'
        ? 'మధ్యస్థ రిస్క్ (Moderate Risk)'
        : 'అధిక రిస్క్ (High Risk)';

  const explanationTe =
    `శిక్షణ పొందిన మా Logistic Regression మోడల్ ప్రకారం (ఎటువంటి వ్యక్తిగత వివక్షా అంశాలు లేకుండా), ` +
    `ఈ దరఖాస్తు ${riskTe} విభాగంలోకి వస్తుంది. అంచనా వేసిన డిఫాల్ట్ సంభావ్యత ${probPct}% మరియు సూచిక స్కోర్ ` +
    `${creditScore}/900. అంచనా నెలవారీ EMI ${emiStr}, కాగా సురక్షిత EMI సామర్థ్యం ${safeStr} ` +
    `(అప్పు-ఆదాయ నిష్పత్తి: ${dtiPct}%). ఈ విశ్లేషణ రుణదాతకు సహాయక సమాచారం మాత్రమే; తుది నిర్ణయం కాదు.`;

  return {
    modelName: MODEL.model_name,
    modelVersion: MODEL.model_version,
    defaultProbability,
    creditScore,
    riskCategory,
    recommendedRateBand,
    maxSafeEmi,
    estimatedEmi: Math.round(estimatedEmi),
    debtToIncomeRatio: Number(dti.toFixed(4)),
    netDisposableIncome: Math.round(income - expenses - existingMonthlyObligation),
    featureInputs: featureMap,
    baseValueLogOdds: MODEL.bias,
    shapContributions: shapContributions.map(({ feature, label, value, shapValue, impact }) => ({
      feature,
      label,
      value,
      shapValue,
      impact,
    })),
    positiveFactors: positiveFactors.map(({ en, te }) => ({ en, te })),
    negativeFactors: negativeFactors.map(({ en, te }) => ({ en, te })),
    explanationEn,
    explanationTe,
    modelMetrics: {
      ...MODEL.metrics,
      trainedAt: MODEL.trained_at,
      explainabilityMethod: MODEL.explainability_method,
      globalFeatureImportance: MODEL.global_feature_importance,
    },
  };
}
