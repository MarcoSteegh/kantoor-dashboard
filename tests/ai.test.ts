// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const renderMocks = vi.hoisted(() => ({ showNotice: vi.fn() }));

vi.mock('../assets/render.ts', () => ({ showNotice: renderMocks.showNotice }));
vi.mock('../assets/utils.ts', () => ({
  escapeText: (s: unknown) => String(s ?? ''),
}));

import {
  AI_PROMPTS,
  getPromptById,
  renderAIPrompts,
  copyAIPrompt,
} from '../assets/ai.ts';

describe('AI_PROMPTS', () => {
  it('bevat minimaal de voorbeeldprompt met alle verplichte velden', () => {
    expect(AI_PROMPTS.length).toBeGreaterThanOrEqual(1);
    for (const p of AI_PROMPTS) {
      expect(p.id).toBeTruthy();
      expect(p.title).toBeTruthy();
      expect(p.category).toBeTruthy();
      expect(p.text).toBeTruthy();
    }
  });

  it("heeft unieke id's (voorbereid voor een promptmodellenbank)", () => {
    const ids = AI_PROMPTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('getPromptById', () => {
  it('vindt een prompt op id', () => {
    expect(getPromptById(AI_PROMPTS[0].id)).toEqual(AI_PROMPTS[0]);
  });

  it('geeft undefined bij een onbekend id', () => {
    expect(getPromptById('onbekend')).toBeUndefined();
  });
});

describe('renderAIPrompts', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
  });

  it('rendert een kaart per prompt met tekst en kopieerknop', () => {
    document.body.innerHTML = '<div id="ai-prompts-list"></div>';

    renderAIPrompts();

    const cards = document.querySelectorAll('.ai-card');
    expect(cards.length).toBe(AI_PROMPTS.length);
    expect(document.querySelector('.ai-prompt-text')?.textContent).toContain(
      AI_PROMPTS[0].text,
    );
    expect(document.querySelector('[data-on="copy-ai-prompt"]')).not.toBeNull();
  });

  it('doet niets zonder container', () => {
    expect(() => renderAIPrompts()).not.toThrow();
  });

  it('toont een lege-melding als er geen prompts zijn', () => {
    document.body.innerHTML = '<div id="ai-prompts-list"></div>';
    const saved = AI_PROMPTS.slice();
    AI_PROMPTS.length = 0;

    renderAIPrompts();

    try {
      expect(document.querySelector('#ai-prompts-list')?.textContent).toContain(
        'Geen prompts',
      );
    } finally {
      AI_PROMPTS.push(...saved);
    }
  });
});

describe('copyAIPrompt', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.clearAllMocks();
  });

  it('kopieert de prompt via het klembord en meldt succes', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const btn = document.createElement('button');
    btn.dataset.promptId = AI_PROMPTS[0].id;

    copyAIPrompt(btn);

    await vi.waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(AI_PROMPTS[0].text),
    );
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Prompt gekopieerd.',
      'success',
    );
  });

  it('doet niets bij een onbekend prompt-id', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const btn = document.createElement('button');
    btn.dataset.promptId = 'onbekend';

    expect(() => copyAIPrompt(btn)).not.toThrow();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('doet niets zonder prompt-id', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    expect(() => copyAIPrompt(document.createElement('button'))).not.toThrow();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('valt zonder clipboard terug op execCommand', () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    const execMock = vi.fn(() => true);
    document.execCommand = execMock as unknown as typeof document.execCommand;
    const btn = document.createElement('button');
    btn.dataset.promptId = AI_PROMPTS[0].id;

    copyAIPrompt(btn);

    expect(execMock).toHaveBeenCalledWith('copy');
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Prompt gekopieerd.',
      'success',
    );
  });
});
