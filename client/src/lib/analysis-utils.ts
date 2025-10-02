/**
 * Analysis utilities for detecting incomplete/generic analyses
 */

/**
 * Detect if analysis is generic/incomplete (lacks detailed information)
 * Returns true if analysis has placeholder text indicating missing data
 */
export function isGenericAnalysis(analysis: any): boolean {
  if (!analysis) return true;
  
  // Check for placeholder/generic phrases in extended sections
  const genericPhrases = [
    'информацията е ограничена',
    'липсва подробна информация',
    'липсва информация',
    'няма достатъчно информация',
    'информацията за детайлен състав',
    'недостатъчна информация',
    'не е налична информация',
  ];
  
  // Check composition, dosage, efficacy sections
  const sectionsToCheck = [
    analysis.composition || '',
    analysis.dosage || '',
    analysis.efficacy || '',
  ];
  
  for (const section of sectionsToCheck) {
    const lowerSection = section.toLowerCase();
    for (const phrase of genericPhrases) {
      if (lowerSection.includes(phrase)) {
        return true;
      }
    }
  }
  
  // Check reasoning fields for generic responses
  const reasoningFields = [
    analysis.activeIngredientsReasoning || '',
    analysis.therapeuticDoseReasoning || '',
    analysis.synergyReasoning || '',
  ];
  
  for (const reasoning of reasoningFields) {
    const lowerReasoning = reasoning.toLowerCase();
    
    // Check for very short generic responses (< 30 chars)
    if (reasoning.length > 0 && reasoning.length < 30) {
      return true;
    }
    
    // Check for placeholder phrases
    for (const phrase of genericPhrases) {
      if (lowerReasoning.includes(phrase)) {
        return true;
      }
    }
  }
  
  return false;
}

/**
 * Get user-friendly message explaining why analysis is incomplete
 */
export function getGenericAnalysisMessage(analysis: any): string {
  if (!analysis) {
    return 'Липсва анализ за този продукт.';
  }
  
  const composition = (analysis.composition || '').toLowerCase();
  
  if (composition.includes('информацията за детайлен състав')) {
    return 'За по-точен анализ, снимайте таблицата със съставките от етикета.';
  }
  
  return 'Анализът е базиран на ограничена информация. Снимайте таблицата със съставките за детайлен анализ.';
}
