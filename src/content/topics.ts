// Editorial topic index for search ("Explore by topic"). Each topic lists verses that
// speak to it directly; tests/content.test.ts checks every reference exists.
export type Topic = {
  key: string;
  en: string;
  hi: string;
  sa?: string;
  aliases: string[];
  refs: string[];
};

export const TOPICS: Topic[] = [
  { key: 'karma', en: 'Karma · action', hi: 'कर्म', sa: 'कर्म', aliases: ['karma', 'action', 'work', 'kriya', 'कर्म', 'कार्य'], refs: ['2.47', '2.48', '2.50', '3.5', '3.8', '3.9', '3.19', '3.27', '4.17', '4.18', '4.20', '5.10', '18.23', '18.46'] },
  { key: 'dharma', en: 'Dharma · righteousness', hi: 'धर्म', sa: 'धर्म', aliases: ['dharma', 'righteousness', 'right', 'virtue', 'धर्म'], refs: ['2.31', '2.33', '3.35', '4.7', '4.8', '18.47', '18.66'] },
  { key: 'bhakti', en: 'Bhakti · devotion', hi: 'भक्ति', sa: 'भक्ति', aliases: ['bhakti', 'devotion', 'love', 'worship', 'devotee', 'भक्ति', 'भक्त'], refs: ['9.22', '9.26', '9.29', '9.34', '11.54', '12.2', '12.6', '12.8', '12.13', '12.14', '18.65'] },
  { key: 'moksha', en: 'Moksha · liberation', hi: 'मोक्ष', sa: 'मोक्ष', aliases: ['moksha', 'liberation', 'freedom', 'mukti', 'nirvana', 'मोक्ष', 'मुक्ति'], refs: ['2.72', '4.9', '5.24', '5.26', '8.5', '8.15', '14.20', '18.66'] },
  { key: 'anger', en: 'Anger', hi: 'क्रोध', sa: 'क्रोध', aliases: ['anger', 'angry', 'wrath', 'rage', 'krodha', 'क्रोध', 'गुस्सा'], refs: ['2.56', '2.62', '2.63', '3.37', '5.23', '5.26', '16.4', '16.21'] },
  { key: 'fear', en: 'Fear', hi: 'भय', sa: 'भय', aliases: ['fear', 'afraid', 'fearless', 'courage', 'bhaya', 'भय', 'डर'], refs: ['2.40', '2.56', '4.10', '12.15', '16.1', '18.30'] },
  { key: 'peace', en: 'Peace', hi: 'शांति', sa: 'शान्ति', aliases: ['peace', 'calm', 'shanti', 'tranquil', 'शांति', 'शान्ति'], refs: ['2.66', '2.70', '2.71', '4.39', '5.12', '5.29', '6.15', '12.12', '18.62'] },
  { key: 'duty', en: 'Duty', hi: 'कर्तव्य', sa: 'स्वधर्म', aliases: ['duty', 'svadharma', 'responsibility', 'कर्तव्य', 'स्वधर्म'], refs: ['2.31', '3.8', '3.19', '3.35', '18.45', '18.47', '18.48'] },
  { key: 'life', en: 'Life & the eternal Self', hi: 'जीवन और आत्मा', sa: 'आत्मा', aliases: ['life', 'soul', 'self', 'atma', 'atman', 'death', 'आत्मा', 'जीवन'], refs: ['2.13', '2.17', '2.20', '2.22', '2.23', '2.27', '15.7'] },
  { key: 'mind', en: 'Mind & meditation', hi: 'मन और ध्यान', sa: 'मनस्', aliases: ['mind', 'meditation', 'dhyana', 'focus', 'मन', 'ध्यान'], refs: ['6.5', '6.6', '6.10', '6.19', '6.26', '6.34', '6.35'] },
  { key: 'knowledge', en: 'Knowledge', hi: 'ज्ञान', sa: 'ज्ञान', aliases: ['knowledge', 'wisdom', 'jnana', 'ज्ञान'], refs: ['4.33', '4.34', '4.37', '4.38', '4.39', '13.7', '13.11'] },
  { key: 'equanimity', en: 'Equanimity', hi: 'समता', sa: 'समत्व', aliases: ['equanimity', 'balance', 'steady', 'samatva', 'समता', 'समत्व'], refs: ['2.14', '2.15', '2.38', '2.48', '6.9', '12.18', '14.24'] },
  { key: 'desire', en: 'Desire', hi: 'कामना', sa: 'काम', aliases: ['desire', 'craving', 'lust', 'kama', 'काम', 'कामना', 'इच्छा'], refs: ['2.55', '2.62', '2.70', '3.37', '3.39', '3.43', '16.21'] },
  { key: 'surrender', en: 'Surrender', hi: 'शरणागति', sa: 'शरण', aliases: ['surrender', 'refuge', 'sharanagati', 'शरण', 'शरणागति'], refs: ['7.14', '18.62', '18.65', '18.66'] },
  { key: 'happiness', en: 'Happiness', hi: 'सुख', sa: 'सुख', aliases: ['happiness', 'joy', 'bliss', 'sukha', 'सुख', 'आनंद'], refs: ['5.21', '6.21', '6.27', '18.37', '18.38', '18.39'] },
  { key: 'food', en: 'Food & discipline', hi: 'आहार और संयम', sa: 'आहार', aliases: ['food', 'diet', 'eating', 'sleep', 'आहार', 'भोजन'], refs: ['6.16', '6.17', '17.8', '17.9', '17.10'] },
];

export function topicByKey(key: string): Topic | undefined {
  return TOPICS.find((t) => t.key === key);
}
