<?php
declare(strict_types=1);

/*
 * Canonieke WWFT/AMLR-constanten. Worden geladen vóór handleApiRequest():
 * dat beëindigt het request met exit, en constanten worden — anders dan
 * functies — niet door PHP gehoist.
 */

const WWFT_STEPS_CORE = [5, 6, 7, 8];

/** Structuurstappen die alleen voor rechtspersonen/organisaties gelden. */
const WWFT_STEPS_STRUCTURE = [1, 2, 3, 4];

/** Open Source Research — canonieke waarden (gelijk aan wwft-osr.ts). */
const WWFT_OSR_SUBJECT_TYPES = ['CLIENT', 'UBO', 'AUTHORIZED_PERSON'];
const WWFT_OSR_CATEGORIES = ['identiteit', 'financieel', 'strafrechtelijk', 'insolventie', 'toezicht', 'internationaal'];
const WWFT_OSR_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'CLEAR', 'HIT', 'INCONCLUSIVE', 'NOT_APPLICABLE'];
const WWFT_OSR_OUTCOMES = ['PENDING', 'CLEAR', 'INCONCLUSIVE', 'HIT'];
const WWFT_OSR_IDENTITY_MATCH = ['', 'exact', 'waarschijnlijk', 'niet_hetzelfde'];
const WWFT_OSR_SOURCE_TYPES = ['', 'officieel', 'nieuws', 'sociaal', 'onbekend'];
const WWFT_OSR_RELIABILITIES = ['', 'A', 'B', 'C', 'D'];
const WWFT_OSR_RELEVANCE = ['', 'relevant', 'niet_relevant'];
const WWFT_OSR_RISK_CATEGORIES = ['', 'integriteit'];
