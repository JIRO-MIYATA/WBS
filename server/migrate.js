const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const iconv = require('iconv-lite');
const sqlite3 = require('sqlite3').verbose();
const pdfParse = require('pdf-parse');
const xlsx = require('xlsx');
const mammoth = require('mammoth');

const dbPath = path.join(__dirname, 'database.sqlite');
const csvPath = path.join(__dirname, '../情ＳＹＳフォーラム.csv');
const attachmentsDir = path.join(__dirname, '../情ＳＹＳフォーラム_0-4608');

// Ensure DB is fresh
if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
const db = new sqlite3.Database(dbPath);

async function extractText(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    try {
        if (ext === '.pdf') {
            const dataBuffer = fs.readFileSync(filePath);
            const data = await pdfParse(dataBuffer);
            return data.text;
        } else if (ext === '.xlsx' || ext === '.xls') {
            const workbook = xlsx.readFile(filePath);
            let text = '';
            workbook.SheetNames.forEach(sheetName => {
                const sheet = workbook.Sheets[sheetName];
                text += xlsx.utils.sheet_to_txt(sheet) + '\n';
            });
            return text;
        } else if (ext === '.doc' || ext === '.docx') {
            const result = await mammoth.extractRawText({ path: filePath });
            return result.value;
        } else if (ext === '.txt' || ext === '.csv') {
             const buf = fs.readFileSync(filePath);
             let txt = iconv.decode(buf, 'utf8');
             if (txt.includes('')) txt = iconv.decode(buf, 'cp932');
             return txt;
        }
    } catch (err) {
        console.error(`Error extracting text from ${filePath}: ${err.message}`);
    }
    return '';
}

function initDb() {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            db.run(`CREATE TABLE posts (
                id TEXT PRIMARY KEY,
                category_2 TEXT, category_3 TEXT, category_x TEXT,
                title TEXT, created_at TEXT, content TEXT, url TEXT,
                author TEXT
            )`);
            db.run(`CREATE TABLE attachments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                post_id TEXT,
                filename TEXT,
                filepath TEXT
            )`);
            // SQLite FTS5 extension requires no rowid.
            // Using uniocde61 tokenizer (built-in, good enough for basic JP split). 
            // In a real prod we might want a custom tokenizer or trigram, but unicode61 works.
            db.run(`CREATE VIRTUAL TABLE posts_fts USING fts5(
                id UNINDEXED, title, content, author, category_2, category_3, category_x,
                tokenize="unicode61"
            )`);
            db.run(`CREATE VIRTUAL TABLE attachments_fts USING fts5(
                attachment_id UNINDEXED, post_id UNINDEXED, filename, extracted_text,
                tokenize="unicode61"
            )`, resolve);
        });
    });
}

function runDb(stmt, params) {
    return new Promise((resolve, reject) => {
        stmt.run(params, function(err) {
            if (err) reject(err); else resolve(this.lastID);
        });
    });
}

async function main() {
    await initDb();
    console.log('Database initialized.');

    const insertPost = db.prepare(`INSERT INTO posts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertPostFts = db.prepare(`INSERT INTO posts_fts (id, title, content, author, category_2, category_3, category_x) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const insertAtt = db.prepare(`INSERT INTO attachments (post_id, filename, filepath) VALUES (?, ?, ?)`);
    const insertAttFts = db.prepare(`INSERT INTO attachments_fts (attachment_id, post_id, filename, extracted_text) VALUES (?, ?, ?, ?)`);

    // Map attachment directory files
    const attachmentFiles = fs.readdirSync(attachmentsDir);
    const attachmentMap = {};
    attachmentFiles.forEach(f => {
        // e.g. "01198-添付１-新会社法ｾﾐﾅｰ.EXE" -> match ID "01198"
        const match = f.match(/^(\d{5})-/);
        if (match) {
            const id = match[1]; // Keep the 5-digit string (e.g. "01198")
            if (!attachmentMap[id]) attachmentMap[id] = [];
            attachmentMap[id].push(f);
        }
    });

    const posts = [];
    fs.createReadStream(csvPath)
        .pipe(iconv.decodeStream('cp932'))
        .pipe(csv())
        .on('data', (row) => posts.push(row))
        .on('end', async () => {
            console.log(`Loaded ${posts.length} posts from CSV. Starting DB inserts...`);
            
            db.run('BEGIN TRANSACTION');
            try {
                for (const row of posts) {
                    // Pad the integer record number to 5 digits to match attachment logic
                    const id = String(row['レコード番号']).padStart(5, '0');
                    const cat2 = row['分類２'];
                    const cat3 = row['分類３'];
                    const catX = row['分類Ｘ'];
                    const title = row['タイトル'];
                    const createdAt = row['登録日'];
                    const content = row['内容'];
                    const url = row['ＵＲＬ'];
                    const author = row['登録者'];

                    await runDb(insertPost, [id, cat2, cat3, catX, title, createdAt, content, url, author]);
                    await runDb(insertPostFts, [id, title, content, author, cat2, cat3, catX]);

                    const rowAtts = attachmentMap[id] || [];
                    for (const filename of rowAtts) {
                        const filepath = path.join(attachmentsDir, filename);
                        const lastId = await runDb(insertAtt, [id, filename, filepath]);
                        
                        console.log(`Extracting text from: ${filename}`);
                        const extractedText = await extractText(filepath);
                        
                        await runDb(insertAttFts, [lastId, id, filename, extractedText]);
                    }
                }
                db.run('COMMIT');
                console.log('Migration completed successfully!');
            } catch (err) {
                db.run('ROLLBACK');
                console.error('Migration failed:', err);
            }
        });
}

main().catch(console.error);
