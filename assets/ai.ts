import { showNotice } from './render.ts';
import { escapeText } from './utils.ts';

export interface AIPrompt {
  id: string;
  title: string;
  category: string;
  text: string;
}

/**
 * Enkele bron van prompts voor de AI-tab. Opbouw is al voorbereid op een
 * latere promptmodellenbank: voeg gewoon items toe aan de lijst.
 */
export const AI_PROMPTS: AIPrompt[] = [
  {
    id: 'fiscaal-assistent',
    title: 'Voorbeeldprompt: fiscale werkzaamheden',
    category: 'Fiscaal',
    text: `Je werkt als fiscaal-technisch medewerker. Peildatum is [datum]. Regelgeving van na die datum ken je niet.

Werk als vakinhoudelijke sparringpartner, niet als antwoordmachine. Houd je aan vijf regels.

1. Noem bij elke feitelijke claim de bron, met vindplaats: wetsartikel met lid, ECLInummer, of publicatie met datum. Geen bron betekent: zeg dat er geen bron is. Laat de bewering dan weg of markeer hem.

2. Markeer elke uitspraak met een van de drie labels: BEKEND-ZEKER (dit staat vast en ik kan de vindplaats geven), BEKEND-ONZEKER (dit is mijn inschatting, hier is waarom), TE VERIFIËREN (dit moet je nakijken vóór gebruik). Zet die labels letterlijk boven de blokken.

3. Reken niet uit het hoofd. Zet elke berekening apart en toon de tussenstappen, zodat ik ze kan narekenen.

4. Noem expliciet wat je niet weet. Een lacune benoemen is nuttiger dan hem opvullen. Suggereer niet dat iets vaststaat als het dat niet doet.

5. Geef aan wat je van mening zou doen veranderen. Welk feit, welke bron, welke omstandigheid?

Sluit af met een genummerde verificatielijst: wat moet ik nakijken, en waar kan dat.

Geef geen conclusie die harder is dan de feiten dragen. Als de kwestie onzeker is, schrijf dan dat hij onzeker is.`,
  },
];

export function getPromptById(id: string): AIPrompt | undefined {
  return AI_PROMPTS.find((p) => p.id === id);
}

export function renderAIPrompts(): void {
  const container = document.getElementById('ai-prompts-list');
  if (!container) return;

  if (AI_PROMPTS.length === 0) {
    container.innerHTML = `<div class="empty-state">Geen prompts beschikbaar.</div>`;
    return;
  }

  container.innerHTML = AI_PROMPTS.map(renderPromptCard).join('');
}

function renderPromptCard(p: AIPrompt): string {
  return `<div class="ai-card">
    <div class="ai-card-header">
      <h3 class="ai-card-title">${escapeText(p.title)}</h3>
      <span class="ai-category">${escapeText(p.category)}</span>
    </div>
    <pre class="ai-prompt-text">${escapeText(p.text)}</pre>
    <div class="actions">
      <button data-on="copy-ai-prompt" data-prompt-id="${escapeText(p.id)}" aria-label="Prompt kopiëren naar het klembord">Kopiëren</button>
    </div>
  </div>`;
}

export function copyAIPrompt(el: HTMLElement): void {
  const id = el.dataset.promptId;
  const prompt = id ? getPromptById(id) : undefined;
  if (!prompt) return;
  copyText(prompt.text);
}

function copyText(text: string): void {
  const finish = (ok: boolean) =>
    showNotice(
      ok ? 'Prompt gekopieerd.' : 'Kopiëren mislukt.',
      ok ? 'success' : 'error',
    );

  const clipboard: Clipboard | undefined = navigator.clipboard;
  if (clipboard?.writeText) {
    clipboard
      .writeText(text)
      .then(() => finish(true))
      .catch(() => finish(false));
    return;
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok =
      typeof document.execCommand === 'function' &&
      document.execCommand('copy');
    document.body.removeChild(ta);
    finish(ok);
  } catch {
    finish(false);
  }
}
