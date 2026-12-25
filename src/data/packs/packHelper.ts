import { CEFRLevel, EntryType, VocabEntry } from '../../types';

/**
 * Compact tuple definition to keep large local-first packs readable and small in bundle size:
 * [term, ipa, type, topic, partOfSpeech, trMeaning, enDefinition, exampleEn, exampleTr, usageNote?]
 */
export type CompactTuple = [
  string,
  string,
  EntryType,
  string,
  string,
  string,
  string,
  string,
  string,
  string?
];

export function hydratePack(level: CEFRLevel, prefix: string, rows: CompactTuple[]): VocabEntry[] {
  return rows.map((row, idx) => {
    const [term, ipa, type, topic, partOfSpeech, trMeaning, enDefinition, exampleEn, exampleTr, usageNote] = row;
    return {
      id: `${prefix}-${String(idx + 1).padStart(3, '0')}`,
      term,
      ipa,
      level,
      type,
      topic,
      partOfSpeech,
      trMeaning,
      enDefinition,
      exampleEn,
      exampleTr,
      usageNote,
    };
  });
}
