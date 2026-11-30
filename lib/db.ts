import type { Client } from '@libsql/client';
import type { ChatEsercizio, ProfiloTest, Tentativo } from '../src/tipi.ts';

// Il tipo di client dipende dalla URL:
// - libsql://... -> Turso via HTTP: funziona su Vercel, nessun binario nativo da caricare
// - file:...     -> file SQLite locale, solo per gli script di prova sul PC
export async function creaClient(): Promise<Client> {
    const url = process.env.TURSO_DATABASE_URL;
    if (!url) throw new Error('TURSO_DATABASE_URL non impostata');

    if (url.startsWith('file:')) {
        const { createClient } = await import('@libsql/client');
        return createClient({ url });
    }

    const { createClient } = await import('@libsql/client/web');
    return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
}

export async function creaTabella(db: Client): Promise<void> {
    await db.execute(`
        CREATE TABLE IF NOT EXISTS tentativi (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            esercizio_id TEXT NOT NULL,
            materia TEXT NOT NULL DEFAULT 'javascript',
            tipo TEXT NOT NULL DEFAULT 'consegna',
            esito INTEGER NOT NULL,
            superati INTEGER NOT NULL,
            totale INTEGER NOT NULL,
            durata_ms INTEGER NOT NULL,
            indizi INTEGER NOT NULL DEFAULT 0,
            lezioni INTEGER NOT NULL DEFAULT 0,
            errori TEXT NOT NULL,
            data TEXT NOT NULL
        )
    `);

    // Le tabelle create prima dell'arrivo delle materie non hanno la colonna:
    // la aggiungiamo senza perdere le righe esistenti.
    const colonne = await db.execute("SELECT name FROM pragma_table_info('tentativi')");
    const haMateria = colonne.rows.some((riga) => riga.name === 'materia');
    if (!haMateria) {
        await db.execute("ALTER TABLE tentativi ADD COLUMN materia TEXT NOT NULL DEFAULT 'javascript'");
    }

    const haLezioni = colonne.rows.some((riga) => riga.name === 'lezioni');
    if (!haLezioni) {
        await db.execute('ALTER TABLE tentativi ADD COLUMN lezioni INTEGER NOT NULL DEFAULT 0');
    }

    const haTipo = colonne.rows.some((riga) => riga.name === 'tipo');
    if (!haTipo) {
        // Le righe salvate prima delle prove automatiche sono tutte consegne.
        await db.execute("ALTER TABLE tentativi ADD COLUMN tipo TEXT NOT NULL DEFAULT 'consegna'");
    }

    await db.execute('CREATE INDEX IF NOT EXISTS idx_tentativi_esercizio ON tentativi(esercizio_id)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_tentativi_data ON tentativi(data)');

    // Test di livello: una riga per materia, riscritta a ogni risposta dell'insegnante.
    await db.execute(`
        CREATE TABLE IF NOT EXISTS profili (
            materia TEXT PRIMARY KEY,
            conversazione TEXT NOT NULL,
            profilo TEXT NOT NULL DEFAULT '',
            aggiornato TEXT NOT NULL
        )
    `);

    // Chat del tutor: una conversazione per esercizio (esercizio_id vuoto = materia).
    await db.execute(`
        CREATE TABLE IF NOT EXISTS chat (
            materia TEXT NOT NULL,
            esercizio_id TEXT NOT NULL DEFAULT '',
            messaggi TEXT NOT NULL,
            aggiornato TEXT NOT NULL,
            PRIMARY KEY (materia, esercizio_id)
        )
    `);
}

export async function salvaTentativo(db: Client, tentativo: Tentativo): Promise<number> {
    const risultato = await db.execute({
        sql: `INSERT INTO tentativi
              (esercizio_id, materia, tipo, esito, superati, totale, durata_ms, indizi, lezioni, errori, data)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
            tentativo.esercizioId,
            tentativo.materia,
            tentativo.tipo,
            tentativo.esito ? 1 : 0,
            tentativo.superati,
            tentativo.totale,
            tentativo.durataMs,
            tentativo.indizi,
            tentativo.lezioni,
            JSON.stringify(tentativo.errori),
            tentativo.data,
        ],
    });

    return Number(risultato.lastInsertRowid ?? 0);
}

export async function leggiTentativi(db: Client, limite = 50): Promise<Tentativo[]> {
    const risultato = await db.execute({
        sql: `SELECT id, esercizio_id, materia, tipo, esito, superati, totale, durata_ms, indizi, lezioni, errori, data
              FROM tentativi ORDER BY id DESC LIMIT ?`,
        args: [limite],
    });

    return risultato.rows.map((riga) => ({
        id: Number(riga.id),
        esercizioId: String(riga.esercizio_id),
        materia: String(riga.materia),
        tipo: String(riga.tipo) === 'prova' ? 'prova' : 'consegna',
        esito: Number(riga.esito) === 1,
        superati: Number(riga.superati),
        totale: Number(riga.totale),
        durataMs: Number(riga.durata_ms),
        indizi: Number(riga.indizi),
        lezioni: Number(riga.lezioni),
        errori: JSON.parse(String(riga.errori)) as string[],
        data: String(riga.data),
    }));
}

// Il test di livello si riscrive a ogni risposta: l'ultimo test vince.
export async function salvaProfilo(db: Client, profilo: ProfiloTest): Promise<void> {
    await db.execute({
        sql: `INSERT INTO profili (materia, conversazione, profilo, aggiornato)
              VALUES (?, ?, ?, ?)
              ON CONFLICT(materia) DO UPDATE SET
                conversazione = excluded.conversazione,
                profilo = excluded.profilo,
                aggiornato = excluded.aggiornato`,
        args: [
            profilo.materia,
            JSON.stringify(profilo.conversazione),
            profilo.profilo,
            profilo.aggiornato,
        ],
    });
}

export async function leggiProfilo(db: Client, materia: string): Promise<ProfiloTest | null> {
    const risultato = await db.execute({
        sql: 'SELECT materia, conversazione, profilo, aggiornato FROM profili WHERE materia = ?',
        args: [materia],
    });

    const riga = risultato.rows[0];
    if (!riga) return null;

    return {
        materia: String(riga.materia),
        conversazione: JSON.parse(String(riga.conversazione)) as ProfiloTest['conversazione'],
        profilo: String(riga.profilo),
        aggiornato: String(riga.aggiornato),
    };
}

export async function eliminaProfilo(db: Client, materia: string): Promise<number> {
    const risultato = await db.execute({
        sql: 'DELETE FROM profili WHERE materia = ?',
        args: [materia],
    });
    return Number(risultato.rowsAffected ?? 0);
}

// La chat si riscrive a ogni risposta: l'ultima versione vince.
export async function salvaChat(db: Client, chat: ChatEsercizio): Promise<void> {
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

export async function leggiChat(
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
        messaggi: JSON.parse(String(riga.messaggi)) as ChatEsercizio['messaggi'],
        aggiornato: String(riga.aggiornato),
    };
}

export async function eliminaChat(
    db: Client,
    materia: string,
    esercizioId: string
): Promise<number> {
    const risultato = await db.execute({
        sql: 'DELETE FROM chat WHERE materia = ? AND esercizio_id = ?',
        args: [materia, esercizioId],
    });
    return Number(risultato.rowsAffected ?? 0);
}
