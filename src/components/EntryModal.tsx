import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { CEFR_LEVELS, ENTRY_TYPES, ENTRY_TYPE_LABELS, TOPICS } from '../data/curriculum';
import { CEFRLevel, EntryType, VocabEntry } from '../types';

interface EntryModalProps {
  open: boolean;
  initialEntry?: VocabEntry | null;
  onClose: () => void;
  onSave: (entry: Omit<VocabEntry, 'id' | 'isCustom' | 'createdAt'>, editId?: string) => void;
}

export const EntryModal: React.FC<EntryModalProps> = ({ open, initialEntry, onClose, onSave }) => {
  const [term, setTerm] = useState('');
  const [ipa, setIpa] = useState('');
  const [level, setLevel] = useState<CEFRLevel>('B1');
  const [type, setType] = useState<EntryType>('kelime');
  const [topic, setTopic] = useState(TOPICS[0]);
  const [partOfSpeech, setPartOfSpeech] = useState('isim');
  const [trMeaning, setTrMeaning] = useState('');
  const [altMeanings, setAltMeanings] = useState('');
  const [enDefinition, setEnDefinition] = useState('');
  const [exampleEn, setExampleEn] = useState('');
  const [exampleTr, setExampleTr] = useState('');
  const [usageNote, setUsageNote] = useState('');
  const [related, setRelated] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initialEntry) {
      setTerm(initialEntry.term);
      setIpa(initialEntry.ipa);
      setLevel(initialEntry.level);
      setType(initialEntry.type);
      setTopic(initialEntry.topic);
      setPartOfSpeech(initialEntry.partOfSpeech);
      setTrMeaning(initialEntry.trMeaning);
      setAltMeanings((initialEntry.altMeanings || []).join(', '));
      setEnDefinition(initialEntry.enDefinition);
      setExampleEn(initialEntry.exampleEn);
      setExampleTr(initialEntry.exampleTr);
      setUsageNote(initialEntry.usageNote || '');
      setRelated((initialEntry.related || []).join(', '));
    } else {
      setTerm('');
      setIpa('');
      setLevel('B1');
      setType('kelime');
      setTopic(TOPICS[0]);
      setPartOfSpeech('isim');
      setTrMeaning('');
      setAltMeanings('');
      setEnDefinition('');
      setExampleEn('');
      setExampleTr('');
      setUsageNote('');
      setRelated('');
    }
    setError('');
  }, [open, initialEntry]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!term.trim() || !trMeaning.trim()) {
      setError('İngilizce ifade ve Türkçe anlam alanları zorunludur.');
      return;
    }

    onSave(
      {
        term: term.trim(),
        ipa: ipa.trim(),
        level,
        type,
        topic,
        partOfSpeech: partOfSpeech.trim() || ENTRY_TYPE_LABELS[type].toLocaleLowerCase('tr-TR'),
        trMeaning: trMeaning.trim(),
        altMeanings: altMeanings
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        enDefinition: enDefinition.trim() || trMeaning.trim(),
        exampleEn: exampleEn.trim() || term.trim(),
        exampleTr: exampleTr.trim() || trMeaning.trim(),
        usageNote: usageNote.trim() || undefined,
        related: related
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
      initialEntry?.id
    );
    onClose();
  };

  const inputClass =
    'w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] bg-white dark:bg-[#0F141B] text-[#14181F] dark:text-[#EDF1F7] placeholder:text-[#7D8B9B] focus:border-[#4F8FF7] dark:focus:border-[#74A8FA] transition-colors';
  const labelClass = 'block text-xs font-medium text-[#4A5968] dark:text-[#A3B1C2] mb-1.5';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#161D26] border border-[#E4E7EC] dark:border-[#2A3644] p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E8ECF0] dark:border-[#242F3D]">
          <h2 id="entry-modal-title" className="text-xl font-semibold text-[#14181F] dark:text-[#EDF1F7]">
            {initialEntry ? 'Kartı Düzenle' : 'Yeni Kart Ekle'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#526071] hover:bg-[#F1F4F7] dark:text-[#9AA8B8] dark:hover:bg-[#222C38] cursor-pointer"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="entry-term" className={labelClass}>
                İngilizce kelime / ifade *
              </label>
              <input
                id="entry-term"
                type="text"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="ör. make up your mind"
                className={inputClass}
                autoFocus
              />
            </div>
            <div>
              <label htmlFor="entry-tr" className={labelClass}>
                Türkçe karşılık *
              </label>
              <input
                id="entry-tr"
                type="text"
                value={trMeaning}
                onChange={(e) => setTrMeaning(e.target.value)}
                placeholder="ör. kararını vermek"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="entry-level" className={labelClass}>
                Seviye
              </label>
              <select
                id="entry-level"
                value={level}
                onChange={(e) => setLevel(e.target.value as CEFRLevel)}
                className={inputClass}
              >
                {CEFR_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="entry-type" className={labelClass}>
                Tür
              </label>
              <select
                id="entry-type"
                value={type}
                onChange={(e) => {
                  const next = e.target.value as EntryType;
                  setType(next);
                  if (next !== 'kelime') {
                    setPartOfSpeech(ENTRY_TYPE_LABELS[next].toLocaleLowerCase('tr-TR'));
                  }
                }}
                className={inputClass}
              >
                {ENTRY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ENTRY_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-2">
              <label htmlFor="entry-topic" className={labelClass}>
                Konu
              </label>
              <select
                id="entry-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className={inputClass}
              >
                {TOPICS.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="entry-ipa" className={labelClass}>
                Telaffuz (IPA)
              </label>
              <input
                id="entry-ipa"
                type="text"
                value={ipa}
                onChange={(e) => setIpa(e.target.value)}
                placeholder="ör. /meɪk ʌp jɔː maɪnd/"
                className={`${inputClass} font-mono text-xs`}
              />
            </div>
            <div>
              <label htmlFor="entry-pos" className={labelClass}>
                Sözcük türü
              </label>
              <input
                id="entry-pos"
                type="text"
                value={partOfSpeech}
                onChange={(e) => setPartOfSpeech(e.target.value)}
                placeholder="isim, fiil, sıfat, deyim..."
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="entry-en-def" className={labelClass}>
              İngilizce kısa tanım
            </label>
            <input
              id="entry-en-def"
              type="text"
              value={enDefinition}
              onChange={(e) => setEnDefinition(e.target.value)}
              placeholder="ör. to finally decide between options"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="entry-ex-en" className={labelClass}>
                Örnek cümle (EN)
              </label>
              <textarea
                id="entry-ex-en"
                rows={2}
                value={exampleEn}
                onChange={(e) => setExampleEn(e.target.value)}
                placeholder="You need to make up your mind before Friday."
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="entry-ex-tr" className={labelClass}>
                Örnek çevirisi (TR)
              </label>
              <textarea
                id="entry-ex-tr"
                rows={2}
                value={exampleTr}
                onChange={(e) => setExampleTr(e.target.value)}
                placeholder="Cumadan önce kararını vermen gerekiyor."
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="entry-alt" className={labelClass}>
                Diğer anlamlar (virgülle ayır)
              </label>
              <input
                id="entry-alt"
                type="text"
                value={altMeanings}
                onChange={(e) => setAltMeanings(e.target.value)}
                placeholder="ör. aklına koymak, netleşmek"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="entry-rel" className={labelClass}>
                İlişkili ifadeler (virgülle ayır)
              </label>
              <input
                id="entry-rel"
                type="text"
                value={related}
                onChange={(e) => setRelated(e.target.value)}
                placeholder="ör. decide, reach a decision"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="entry-note" className={labelClass}>
              Kullanım notu / sık yapılan hata
            </label>
            <input
              id="entry-note"
              type="text"
              value={usageNote}
              onChange={(e) => setUsageNote(e.target.value)}
              placeholder="İpucu, köken veya edat bilgisi..."
              className={inputClass}
            />
          </div>

          {error && (
            <p className="text-sm text-[#B91C1C] dark:text-[#FCA5A5]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E8ECF0] dark:border-[#242F3D]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg border border-[#D4DBE3] dark:border-[#2C3947] text-[#394654] dark:text-[#C5D0DC] hover:bg-[#F5F7FA] dark:hover:bg-[#1E2733] transition-colors cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 text-sm font-semibold rounded-lg bg-[#4F8FF7] text-white hover:bg-[#3674DE] dark:bg-[#4F8FF7] dark:hover:bg-[#649FF9] transition-colors cursor-pointer"
            >
              {initialEntry ? 'Değişiklikleri Kaydet' : 'Kütüphaneye Ekle'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
