const API_BASE = '/kantoor-dashboard';
const debugMode = new URLSearchParams(window.location.search).has('debug');
const STATUSES = ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'];
const PRIORITIES = ['Hoog', 'Normaal', 'Laag'];
const dossierTypes = ['Advies', 'Beroep', 'Bezwaar', 'BTW', 'Dividendbelasting', 'Erfbelasting', 'Financiële planning', 'IB', 'Jaarrekening', 'Loonheffing', 'Overig', 'Schenkbelasting', 'VPB'];
const defaultMeta = Object.freeze({ client: '', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' });
