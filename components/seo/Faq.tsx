/** Daftar tanya-jawab (dirender di server) + data terstruktur FAQPage dari isi yang sama. */
export type FaqItem = [question: string, answer: string];

export const faqJsonLd = (items: FaqItem[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

export default function Faq({ id, title, items }: { id: string; title: string; items: FaqItem[] }) {
  return (
    <section className="mt-16 max-w-3xl" aria-labelledby={id}>
      <h2 id={id} className="font-display text-2xl sm:text-3xl font-bold text-brand-ink">{title}</h2>
      <div className="mt-6 divide-y divide-brand-olive/15 rounded-3xl border border-brand-olive/20 bg-white">
        {items.map(([q, a]) => (
          <details key={q} className="group p-5">
            <summary className="cursor-pointer list-none font-semibold text-gray-900 marker:hidden">
              <h3 className="inline">{q}</h3>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-gray-600">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
