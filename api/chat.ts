import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Client } from '@libsql/client';

// Copia di src/tipi.ts: gli endpoint dentro api/ devono essere autosufficienti
// (Vercel non spedisce i file condivisi dentro api/ né li risolve da fuori).
type Messaggio = {
    role: 'user' | 'assistant';
    content: string;
};

type ChatEsercizio = {
    materia: string;
    esercizioId: string;
    messaggi: Messaggio[];
    aggiornato: string;
};

const MAX_MESSAGGI = 40;
const MAX_CARATTERI_MESSAGGIO = 4000;
const MAX_CARATTERI_TOTALI = 60000;

// Copia di lib/auth.ts: stessa ragione della copia dei tipi qui sopra.
function autorizza(req: VercelRequest, res: VercelResponse): boolean {
    const intestazione = req.headers['x-app-password'];
    const password = Array.isArray(intestazione) ? intestazione[0] : intestazione;

    if (!process.env.APP_PASSWORD || password !== process.env.APP_PASSWORD) {
        res.status(401).json({ error: 'Non autorizzato' });
        return false;
    }

    return true;
}

// Il tipo di client dipende dalla URL (vedi api/tentativi.ts).
async function creaClient(): Promise<Client> {
    const url = process.env.TURSO_DATABASE_URL;
    if (!url) throw new Error('TURSO_DATABASE_URL non impostata');

    if (url.startsWith('file:')) {
        const { createClient } = await import('@libsql/client');
        return createClient({ url });
    }

    const { createClient } = await import('@libsql/client/web');
    return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
}

function leggiTesto(valore: unknown, massimo: number, vuotoAmmesso = false): string | null {
    if (typeof valore !== 'string') return null;
    const pulito = valore.trim();
    if (pulito.length > massimo) return null;
    if (pulito.length === 0 && !vuotoAmmesso) return null;
    return pulito;
}

function valoreQuery(grezzo: string | string[] | undefined): unknown {
    return Array.isArray(grezzo) ? grezzo[0] : grezzo;
}

// Controlla il corpo di una PUT e restituisce la chat pronta da salvare.
function validaChat(corpo: unknown): ChatEsercizio | null {
    if (typeof corpo !== 'object' || corpo === null) return null;
    const dati = corpo as Record<string, unknown>;

    const materia = leggiTesto(dati.materia, 100);
    if (!materia) return null;

    // Vuoto = materia senza esercizi: è una chat legittima.
    const esercizioId = leggiTesto(dati.esercizioId, 120, true);
    if (esercizioId === null) return null;

    if (!Array.isArray(dati.messaggi)) return null;
    if (dati.messaggi.length === 0 || dati.messaggi.length > MAX_MESSAGGI) return null;

    let caratteriTotali = 0;
    const messaggi: Messaggio[] = [];
    for (const voce of dati.messaggi) {
        if (typeof voce !== 'object' || voce === null) return null;
        const messaggio = voce as Record<string, unknown>;

        if (messaggio.role !== 'user' && messaggio.role !== 'assistant') return null;
        if (typeof messaggio.content !== 'string') return null;
        if (messaggio.content.trim().length === 0) return null;
        if (messaggio.content.length > MAX_CARATTERI_MESSAGGIO) return null;

        caratteriTotali += messaggio.content.length;
        if (caratteriTotali > MAX_CARATTERI_TOTALI) return null;

        messaggi.push({ role: messaggio.role, content: messaggio.content });
    }

    return {
        materia,
        esercizioId,
        messaggi,
        // la data la decide il server: dal browser non è affidabile
        aggiornato: new Date().toISOString(),
    };
}

async function leggiChat(
    db: Client,
    materia: string,
    esercizioId: string
): Promise<ChatEsercizio | null> {
    const risultato = await db.execute({
        sql: 'SELECT materia, esercizio_id, messaggi, aggiornato FROM chat WHERE materia = ? AND esercizio_id = ?',
        args: [materia, esercizioId],
    });

    const riga = risultato.rows[0];
    if (!riga) return null;

    return {
        materia: String(riga.materia),
        esercizioId: String(riga.esercizio_id),
        messaggi: JSON.parse(String(riga.messaggi)) as Messaggio[],
        aggiornato: String(riga.aggiornato),
    };
}

async function salvaChat(db: Client, chat: ChatEsercizio): Promise<void> {
    await db.execute({
        sql: `INSERT INTO chat (materia, esercizio_id, messaggi, aggiornato)
              VALUES (?, ?, ?, ?)
              ON CONFLICT(materia, esercizio_id) DO UPDATE SET
                messaggi = excluded.messaggi,
                aggiornato = excluded.aggiornato`,
        args: [
            chat.materia,
            chat.esercizioId,
            JSON.stringify(chat.messaggi),
            chat.aggiornato,
        ],
    });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (!autorizza(req, res)) return;

    if (req.method === 'GET' || req.method === 'DELETE') {
        const materia = leggiTesto(valoreQuery(req.query.materia), 100);
        if (!materia) return res.status(400).json({ error: 'Materia non valida' });

        const esercizioId = leggiTesto(valoreQuery(req.query.esercizio), 120, true);
        if (esercizioId === null) return res.status(400).json({ error: 'Esercizio non valido' });

        try {
            const db = await creaClient();

            if (req.method === 'DELETE') {
                const risultato = await db.execute({
                    sql: 'DELETE FROM chat WHERE materia = ? AND esercizio_id = ?',
                    args: [materia, esercizioId],
                });
                return res.status(200).json({ eliminati: Number(risultato.rowsAffected ?? 0) });
            }

            const chat = await leggiChat(db, materia, esercizioId);
            return res.status(200).json({ chat });
        } catch (errore) {
            console.error(
                req.method === 'DELETE' ? 'Cancellazione chat fallita:' : 'Lettura chat fallita:',
                errore instanceof Error ? errore.message : String(errore)
            );
            return res
                .status(503)
                .json({ error: req.method === 'DELETE' ? 'Cancellazione non disponibile' : 'Lettura non disponibile' });
        }
    }

    if (req.method !== 'PUT') {
        return res.status(405).json({ error: 'Metodo non consentito' });
    }

    const chat = validaChat(req.body);
    if (!chat) {
        return res.status(400).json({ error: 'Dati della chat non validi' });
    }

    try {
        const db = await creaClient();
        await salvaChat(db, chat);
        return res.status(200).json({ ok: true });
    } catch (errore) {
        console.error(
            'Salvataggio chat fallito:',
            errore instanceof Error ? errore.message : String(errore)
        );
        return res.status(503).json({ error: 'Salvataggio non disponibile' });
    }
}
