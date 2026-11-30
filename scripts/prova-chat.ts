/* eslint-disable @typescript-eslint/no-explicit-any */
// Prova completa di /api/chat con req/res finti e database locale.
// Non usa la rete e non consuma quote IA.
import { rmSync } from 'node:fs';
import handler from '../api/chat.ts';
import { creaClient, creaTabella, leggiChat } from '../lib/db.ts';
import { ultimiMessaggi } from '../src/chat.ts';
import type { Messaggio } from '../src/tutor.ts';

process.env.APP_PASSWORD = 'prova';
process.env.TURSO_DATABASE_URL = 'file:prova-chat.db';

rmSync('prova-chat.db', { force: true });

const db = await creaClient();
await creaTabella(db);
db.close();

function makeRes() {
    const res: any = {
        codice: 0,
        corpo: null as unknown,
        status(codice: number) {
            res.codice = codice;
            return res;
        },
        json(corpo: unknown) {
            res.corpo = corpo;
            return res;
        },
    };
    return res;
}

const conPassword = { 'x-app-password': 'prova' };

async function prova(nome: string, req: any, atteso: number): Promise<any> {
    const res = makeRes();
    await handler(req, res);
    const segno = res.codice === atteso ? 'OK     ' : 'FALLITO';
    console.log(`${segno} ${nome}: atteso ${atteso}, ottenuto ${res.codice}`, res.corpo);
    return res;
}

const messaggi: Messaggio[] = [
    { role: 'user', content: 'Perché il mio ciclo parte da 1?' },
    {
        role: 'assistant',
        content: 'Perché gli indici partono da 0: se inizi da 1 salti il primo elemento.',
    },
];

const chat = {
    materia: 'javascript',
    esercizioId: 'somma-due-numeri',
    messaggi,
};

// --- password ---------------------------------------------------------------

await prova('GET senza password', { method: 'GET', headers: {}, query: {} }, 401);
await prova('PUT senza password', { method: 'PUT', headers: {}, body: chat }, 401);
await prova('DELETE senza password', { method: 'DELETE', headers: {}, query: {} }, 401);

// --- parametri --------------------------------------------------------------

await prova('GET senza materia', { method: 'GET', headers: conPassword, query: {} }, 400);
await prova('GET materia vuota', { method: 'GET', headers: conPassword, query: { materia: ' ' } }, 400);
await prova(
    'GET esercizio troppo lungo',
    {
        method: 'GET',
        headers: conPassword,
        query: { materia: 'javascript', esercizio: 'x'.repeat(121) },
    },
    400
);
await prova(
    'DELETE esercizio non testuale',
    { method: 'DELETE', headers: conPassword, query: { materia: 'javascript', esercizio: 5 } },
    400
);

// --- validazione della PUT --------------------------------------------------

await prova(
    'messaggi vuoti',
    { method: 'PUT', headers: conPassword, body: { ...chat, messaggi: [] } },
    400
);
await prova(
    'troppi messaggi',
    {
        method: 'PUT',
        headers: conPassword,
        body: { ...chat, messaggi: Array.from({ length: 41 }, () => ({ role: 'user', content: 'x' })) },
    },
    400
);
await prova(
    'ruolo non valido',
    {
        method: 'PUT',
        headers: conPassword,
        body: { ...chat, messaggi: [{ role: 'system', content: 'x' }] },
    },
    400
);
await prova(
    'messaggio vuoto',
    {
        method: 'PUT',
        headers: conPassword,
        body: { ...chat, messaggi: [{ role: 'user', content: '   ' }] },
    },
    400
);
await prova(
    'messaggio troppo lungo',
    {
        method: 'PUT',
        headers: conPassword,
        body: { ...chat, messaggi: [{ role: 'user', content: 'x'.repeat(4001) }] },
    },
    400
);
await prova(
    'esercizio mancante nel corpo',
    { method: 'PUT', headers: conPassword, body: { materia: 'javascript', messaggi } },
    400
);

// --- salvataggio e lettura --------------------------------------------------

await prova('PUT valido', { method: 'PUT', headers: conPassword, body: chat }, 200);
const letta = await prova(
    'GET stesso esercizio',
    { method: 'GET', headers: conPassword, query: { materia: 'javascript', esercizio: 'somma-due-numeri' } },
    200
);
const corpoLetto = letta.corpo as { chat?: { messaggi?: Messaggio[] } | null };
console.log(
    corpoLetto.chat?.messaggi?.length === 2
        ? 'OK      la chat letta ha i 2 messaggi'
        : 'FALLITO la chat letta non ha i messaggi'
);

await prova(
    'GET altro esercizio (isolamento)',
    { method: 'GET', headers: conPassword, query: { materia: 'javascript', esercizio: 'ripeti-testo' } },
    200
).then((r) => {
    const c = r.corpo as { chat?: unknown };
    console.log(c.chat === null ? 'OK      altro esercizio vuoto' : 'FALLITO isolamento rotto');
});

await prova(
    'GET stessa materia senza esercizio',
    { method: 'GET', headers: conPassword, query: { materia: 'javascript', esercizio: '' } },
    200
).then((r) => {
    const c = r.corpo as { chat?: unknown };
    console.log(c.chat === null ? 'OK      chat della materia distinta' : 'FALLITO chiave vuota non distinta');
});

const aggiornata = {
    ...chat,
    messaggi: [{ role: 'user', content: 'Seconda domanda' }],
};
await prova('PUT aggiorna la stessa chat', { method: 'PUT', headers: conPassword, body: aggiornata }, 200);

const lettura = await creaClient();
const dopo = await leggiChat(lettura, 'javascript', 'somma-due-numeri');
console.log(
    dopo && dopo.messaggi.length === 1 && dopo.messaggi[0].content === 'Seconda domanda'
        ? 'OK      la seconda PUT ha sostituito i messaggi'
        : 'FALLITO la seconda PUT non ha aggiornato'
);

const chatMateria = { materia: 'react', esercizioId: '', messaggi };
await prova('PUT chat di una materia senza esercizi', { method: 'PUT', headers: conPassword, body: chatMateria }, 200);
const react = await leggiChat(lettura, 'react', '');
console.log(
    react && react.esercizioId === '' && react.messaggi.length === 2
        ? 'OK      chat della materia salvata'
        : 'FALLITO chat della materia non salvata'
);
lettura.close();

// --- eliminazione -----------------------------------------------------------

const cancellazione = await prova(
    'DELETE',
    {
        method: 'DELETE',
        headers: conPassword,
        query: { materia: 'javascript', esercizio: 'somma-due-numeri' },
    },
    200
);
console.log(
    (cancellazione.corpo as { eliminati?: number }).eliminati === 1
        ? 'OK      DELETE ha eliminato 1 riga'
        : 'FALLITO DELETE non ha eliminato la riga'
);

await prova(
    'GET dopo DELETE',
    { method: 'GET', headers: conPassword, query: { materia: 'javascript', esercizio: 'somma-due-numeri' } },
    200
).then((r) => {
    const c = r.corpo as { chat?: unknown };
    console.log(c.chat === null ? 'OK      dopo DELETE la chat e vuota' : 'FALLITO la chat e ancora li');
});

await prova('metodo non consentito', { method: 'POST', headers: conPassword, body: chat }, 405);

// --- taglio dei messaggi ----------------------------------------------------

const tanti: Messaggio[] = Array.from({ length: 45 }, (_, indice) => ({
    role: indice % 2 === 0 ? 'user' : 'assistant',
    content: `messaggio ${indice}`,
}));
const ultimi = ultimiMessaggi(tanti);
console.log(
    ultimi.length === 40 && ultimi[39].content === 'messaggio 44' && ultimi[0].content === 'messaggio 5'
        ? 'OK      ultimiMessaggi tiene gli ultimi 40'
        : 'FALLITO ultimiMessaggi'
);
