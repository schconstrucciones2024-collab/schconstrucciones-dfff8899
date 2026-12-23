import { useEffect, useRef, useState } from "react";
import { Check, Minus } from "lucide-react";
import { Accordion, AccordionContent, AccordionHeader, AccordionItem, AccordionTrigger } from "@radix-ui/react-accordion";
import { Barras } from "@/components/sitio/Barras";
import { BotonEnlace } from "@/components/sitio/Boton";
import { FAQ_CATEGORIES, FAQ_WHATSAPP, faqs, type FaqBlock, type FaqCategory } from "@/data/faqs";
import { Reveal, reducedMotion } from "@/lib/motion";
import "./faq.css";

function AnswerBlock({ block }: { block: FaqBlock }) {
  if (block.type === "table") return (
    <div className="faq-tabla" tabIndex={0} role="region" aria-label={block.caption}>
      <table>
        <caption className="sr-only">{block.caption}</caption>
        <thead><tr>{block.headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
        <tbody>{block.rows.map((row) => <tr key={row[0]}>{row.map((cell, index) => index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index} className="cifras">{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
  if (block.type === "list") return (
    <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {block.items.map((item) => (
        <li key={item} className="flex gap-3">
          {block.checked ? <Check aria-hidden="true" className="mt-1 size-5 shrink-0 text-primary" /> : <Minus aria-hidden="true" className="mt-1 size-5 shrink-0 text-muted-foreground" />}
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
  if (block.type === "steps") return (
    <ol className="faq-pasos">
      {block.items.map((item, index) => <li key={item}><b className="cifras" aria-hidden="true">{index + 1}</b><span>{item}</span></li>)}
    </ol>
  );
  if (block.type === "highlight") return <p className="titulo-4 text-primary">{block.text}</p>;
  if (block.type === "note") return <p className="rotulo text-muted-foreground">{block.text}</p>;
  return <div>{block.title && <h4 className="titulo-4 mb-2">{block.title}</h4>}<p>{block.text}</p></div>;
}

export function FAQSection() {
  const [category, setCategory] = useState<FaqCategory>("Todas");
  const [openId, setOpenId] = useState(faqs[0]?.id ?? "");
  const [focusId, setFocusId] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const visible = faqs.filter((faq) => category === "Todas" || faq.category === category);

  useEffect(() => {
    const followHash = () => {
      const id = window.location.hash.slice(1);
      if (!faqs.some((faq) => faq.id === id)) return;
      setCategory("Todas");
      setOpenId(id);
      setFocusId(id);
    };
    followHash();
    window.addEventListener("hashchange", followHash);
    return () => window.removeEventListener("hashchange", followHash);
  }, []);

  useEffect(() => {
    if (!focusId) return;
    const frame = requestAnimationFrame(() => {
      const trigger = sectionRef.current?.querySelector<HTMLButtonElement>(`[data-faq-id="${focusId}"]`);
      trigger?.focus({ preventScroll: true });
      trigger?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "instant" : "smooth" });
      setFocusId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusId, openId, category]);

  function filter(next: FaqCategory) {
    setCategory(next);
    if (!faqs.some((faq) => faq.id === openId && (next === "Todas" || faq.category === next))) {
      setOpenId(faqs.find((faq) => next === "Todas" || faq.category === next)?.id ?? "");
    }
  }

  return (
    <section ref={sectionRef} id="preguntas-frecuentes" data-tema="papel" aria-labelledby="faq-title" className="aire">
      <div className="lienzo grid grid-cols-1 items-start gap-x-16 gap-y-12 lg:grid-cols-12">
        <div className="lg:sticky lg:top-[calc(var(--cabecera)+3rem)] lg:col-span-4">
          <Reveal>
            <h2 id="faq-title" className="titulo-2">Preguntas frecuentes</h2>
            <p className="mt-5 max-w-[40ch] text-muted-foreground">Lo que más nos consultan antes de construir, respondido con claridad y sin letra chica.</p>
          </Reveal>
          <div className="faq-filtros" role="group" aria-label="Filtrar preguntas por categoría">
            {FAQ_CATEGORIES.map((c) => {
              const cuantas = c === "Todas" ? faqs.length : faqs.filter((faq) => faq.category === c).length;
              return <button key={c} type="button" aria-pressed={category === c} onClick={() => filter(c)}><span>{c}</span><span className="cifras" aria-label={`${cuantas} preguntas`}>{cuantas}</span></button>;
            })}
          </div>
          <div className="mt-10 hidden lg:block">
            <p className="titulo-4">¿Te quedó alguna duda?</p>
            <p className="mb-5 mt-1.5 text-muted-foreground">Contanos tu proyecto y te respondemos.</p>
            <BotonEnlace href={FAQ_WHATSAPP} aspecto="linea" chico>Consultar por WhatsApp</BotonEnlace>
          </div>
        </div>

        <Accordion type="single" collapsible value={openId} onValueChange={setOpenId} className="faq-lista lg:col-span-8">
          {visible.map((faq) => (
            <AccordionItem key={faq.id} value={faq.id} id={faq.id} className="faq-item">
              <AccordionHeader>
                <AccordionTrigger data-faq-id={faq.id} className="faq-pregunta">
                  <span className="titulo-3">{faq.question}</span>
                  <Barras hacia={openId === faq.id ? "arriba" : "abajo"} className="!h-4 !w-[1.15rem] text-primary" />
                </AccordionTrigger>
              </AccordionHeader>
              <AccordionContent className="faq-respuesta">
                <div className="flex max-w-[52rem] flex-col gap-6 pb-10 pr-2 pt-1">
                  {faq.label && <p className="rotulo font-semibold text-primary">{faq.label}</p>}
                  {faq.blocks.map((block, index) => <AnswerBlock key={index} block={block} />)}
                  {faq.image && <img src={faq.image.src} alt={faq.image.alt} width={faq.image.width} height={faq.image.height} loading="lazy" className="h-auto w-full object-cover" />}
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>

        <div className="lg:hidden">
          <p className="titulo-4">¿Te quedó alguna duda?</p>
          <p className="mb-5 mt-1.5 text-muted-foreground">Contanos tu proyecto y te respondemos.</p>
          <BotonEnlace href={FAQ_WHATSAPP} aspecto="linea" className="w-full sm:w-auto">Consultar por WhatsApp</BotonEnlace>
        </div>
      </div>
    </section>
  );
}
