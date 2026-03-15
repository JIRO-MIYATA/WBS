const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const basicAuth = require('express-basic-auth');
const multer = require('multer');

const app = express();
app.use(cors());
app.use(express.json());

// --- Basic Auth Setup ---
// In production (Render), these will be set via Environment Variables.
// For local testing, we provide a default fallback.
const USERNAME = process.env.AUTH_USERNAME || 'admin';
const PASSWORD = process.env.AUTH_PASSWORD || 'secret';

app.use(basicAuth({
    users: { [USERNAME]: PASSWORD },
    challenge: true,
    realm: 'Bulletin Board Migration'
}));

// In production (Render), we mount a persistent disk at this path to keep SQLite data between restarts
const DATA_DIR = process.env.RENDER ? '/opt/render/project/src/server/data' : __dirname;
const dbPath = path.join(DATA_DIR, 'database.sqlite');

const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READWRITE, (err) => {
    if (err) console.error('Error opening database:', err.message);
    else console.log('Connected to the SQLite database at:', dbPath);
});

// --- Multer Setup for File Uploads ---
const uploadDir = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        // Use a timestamp to prevent filename collisions
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + '-' + file.originalname);
    }
});
const upload = multer({ storage: storage });

// GET /api/posts - List posts with pagination, search, sort, and year filter
app.get('/api/posts', (req, res) => {
    const { q, page = 1, limit = 20, category, sort = 'id', order = 'desc', year } = req.query;
    const offset = (page - 1) * limit;

    let countQuery = `SELECT COUNT(*) as total FROM posts p`;
    let dataQuery = `
        SELECT p.id, p.title, p.author, p.created_at, p.category_2, p.category_3,
               (SELECT COUNT(a.id) FROM attachments a WHERE a.post_id = p.id) as attachment_count
        FROM posts p
    `;
    let params = [];
    let conditions = [];

    if (q) {
        // Use FTS5 match
        const searchClause = `
            p.id IN (
                SELECT id FROM posts_fts WHERE posts_fts MATCH ?
                UNION
                SELECT post_id FROM attachments_fts WHERE attachments_fts MATCH ?
            )
        `;
        conditions.push(searchClause);
        // wrap search terms in quotes for simple FTS5 syntax
        const term = `"${q.replace(/"/g, '""')}"`;
        params.push(term, term);
    }

    if (category) {
        conditions.push(`(p.category_2 = ? OR p.category_3 = ? OR p.category_x = ?)`);
        params.push(category, category, category);
    }

    if (year) {
        // created_at is like '2004/12/7'
        conditions.push(`p.created_at LIKE ?`);
        params.push(`${year}/%`);
    }

    if (conditions.length > 0) {
        const whereClause = ` WHERE ` + conditions.join(' AND ');
        countQuery += whereClause;
        dataQuery += whereClause;
    }

    // Safely construct ORDER BY
    const validSortColumns = ['title', 'author', 'created_at', 'category_2'];
    const sortCol = validSortColumns.includes(sort) ? sort : 'id';
    const sortDir = order.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    dataQuery += ` ORDER BY p.${sortCol} ${sortDir} LIMIT ? OFFSET ?`;
    
    db.get(countQuery, params, (err, countResult) => {
        if (err) return res.status(500).json({ error: err.message });
        const dataParams = [...params, limit, offset];
        db.all(dataQuery, dataParams, (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({
                total: countResult.total,
                page: Number(page),
                totalPages: Math.ceil(countResult.total / limit),
                posts: rows
            });
        });
    });
});

// GET /api/posts/:id - Get details of a single post by id
app.get('/api/posts/:id', (req, res) => {
    const { id } = req.params;
    db.get(`SELECT id, title, author, created_at, category_2, category_3, content, url FROM posts WHERE id = ?`, [id], (err, post) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!post) return res.status(404).json({ error: 'Post not found' });

        db.all(`SELECT id, filename FROM attachments WHERE post_id = ?`, [id], (err, attachments) => {
            if (err) return res.status(500).json({ error: err.message });
            post.attachments = attachments || [];
            res.json(post);
        });
    });
});

// GET /api/attachments/:id/view
app.get('/api/attachments/:id/view', (req, res) => {
    const { id } = req.params;
    db.get(`SELECT filepath, filename FROM attachments WHERE id = ?`, [id], (err, row) => {
        if (err || !row) return res.status(404).send('Attachment not found');
        
        // Fix absolute paths saved during local migration to work on the cloud
        let servePath = row.filepath;
        if (process.env.RENDER) {
            // Assume the attachments directory is uploaded alongside the server folder
            servePath = path.join(__dirname, '..', '情ＳＹＳフォーラム_0-4608', row.filename);
        }

        // Encode filename for the header to avoid issues with Japanese characters
        const encodedName = encodeURIComponent(row.filename);
        res.sendFile(servePath, {
            headers: {
                'Content-Disposition': `inline; filename*=UTF-8''${encodedName}`
            }
        });
    });
});

// POST /api/posts - Create a new post with optional file attachments
app.post('/api/posts', upload.array('files'), (req, res) => {
    const { title, content, author, category_2, category_3, category_x } = req.body;
    const createdAt = new Date().toISOString().split('T')[0].replace(/-/g, '/'); // Match 'YYYY/MM/DD' format

    // First find the maximum numeric ID
    db.get(`SELECT MAX(CAST(id AS INTEGER)) as maxId FROM posts`, [], (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        
        // Generate sequential new ID based on the max existing id
        // Default to '1' if the table is empty
        const newIdNum = row && row.maxId ? Math.floor(Number(row.maxId)) + 1 : 1;
        const newId = newIdNum.toString();

        db.serialize(() => {
            db.run(`BEGIN TRANSACTION`);
            
            // 1. Insert into main posts table
            const stmtPost = db.prepare(`INSERT INTO posts (id, title, content, author, created_at, category_2, category_3, category_x) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
            stmtPost.run([newId, title, content, author, createdAt, category_2, category_3, category_x]);
            
            // 2. Insert into FTS table for search
            const stmtFts = db.prepare(`INSERT INTO posts_fts (id, title, content, author, category_2, category_3, category_x) VALUES (?, ?, ?, ?, ?, ?, ?)`);
            stmtFts.run([newId, title, content, author, category_2, category_3, category_x], function(ftsErr) {
                if (ftsErr) {
                    db.run(`ROLLBACK`);
                    return res.status(500).json({ error: ftsErr.message });
                }

                // 3. Handle uploaded files
                if (req.files && req.files.length > 0) {
                    const stmtAttachment = db.prepare(`INSERT INTO attachments (id, post_id, filepath, filename) VALUES (?, ?, ?, ?)`);
                    const stmtAttachmentFts = db.prepare(`INSERT INTO attachments_fts (post_id, extracted_text) VALUES (?, ?)`);
                    
                    req.files.forEach(file => {
                        const fileId = Date.now().toString() + Math.floor(Math.random() * 1000).toString();
                        stmtAttachment.run([fileId, newId, file.path, file.originalname]);
                        stmtAttachmentFts.run([newId, file.originalname]);
                    });
                    stmtAttachment.finalize();
                    stmtAttachmentFts.finalize();
                }

                db.run(`COMMIT`, (commitErr) => {
                    if (commitErr) {
                        return res.status(500).json({ error: commitErr.message });
                    }
                    res.json({ id: newId, status: 'success' });
                });
            });
            
            stmtPost.finalize();
            stmtFts.finalize();
        });
    });
});

// PUT /api/posts/:id - Update an existing post with optional file additions/removals
app.put('/api/posts/:id', upload.array('files'), (req, res) => {
    const { id } = req.params;
    const { title, content, author, category_2, category_3, category_x } = req.body;
    
    // filesToDelete might be a single string or an array of strings
    let filesToDelete = req.body.filesToDelete || [];
    if (typeof filesToDelete === 'string') {
        filesToDelete = [filesToDelete];
    }

    db.serialize(() => {
        db.run(`BEGIN TRANSACTION`);
        
        // 1. Update main posts table
        const stmtPost = db.prepare(`UPDATE posts SET title = ?, content = ?, author = ?, category_2 = ?, category_3 = ?, category_x = ? WHERE id = ?`);
        stmtPost.run([title, content, author, category_2, category_3, category_x, id]);
        
        // 2. Update FTS table for search
        const stmtFts = db.prepare(`UPDATE posts_fts SET title = ?, content = ?, author = ?, category_2 = ?, category_3 = ?, category_x = ? WHERE id = ?`);
        stmtFts.run([title, content, author, category_2, category_3, category_x, id], function(ftsErr) {
            if (ftsErr) {
                db.run(`ROLLBACK`);
                return res.status(500).json({ error: ftsErr.message });
            }

            // 3. Handle deletion of existing attachments
            if (filesToDelete.length > 0) {
                const placeholders = filesToDelete.map(() => '?').join(',');
                db.all(`SELECT id, filepath FROM attachments WHERE id IN (${placeholders}) AND post_id = ?`, [...filesToDelete, id], (err, rowsToDelete) => {
                    if (err) {
                        db.run(`ROLLBACK`);
                        return res.status(500).json({ error: err.message });
                    }

                    // Delete from DB
                    db.run(`DELETE FROM attachments WHERE id IN (${placeholders}) AND post_id = ?`, [...filesToDelete, id]);
                    
                    // Note: Ideally we should update attachments_fts too, but since we only indexed the name on creation,
                    // we would need a more complex way to remove just the FTS entry for this specific file or recreate it.
                    // For simplicity in this SQLite FTS setup, if a file is deleted, it might still match an old search query 
                    // until the FTS is rebuilt, unless we uniquely map attachments_fts rows to attachment IDs.
                    
                    // Try to delete physical files
                    if (rowsToDelete && rowsToDelete.length > 0) {
                         rowsToDelete.forEach(att => {
                            if (att.filepath && fs.existsSync(att.filepath) && att.filepath.includes(uploadDir)) {
                                try {
                                    fs.unlinkSync(att.filepath);
                                } catch (e) {
                                    console.error(`Failed to delete file during update: ${att.filepath}`, e);
                                }
                            }
                        });
                    }
                    
                    proceedWithNewFiles();
                });
            } else {
                proceedWithNewFiles();
            }

            // 4. Handle newly uploaded files
            function proceedWithNewFiles() {
                if (req.files && req.files.length > 0) {
                    const stmtAttachment = db.prepare(`INSERT INTO attachments (id, post_id, filepath, filename) VALUES (?, ?, ?, ?)`);
                    const stmtAttachmentFts = db.prepare(`INSERT INTO attachments_fts (post_id, extracted_text) VALUES (?, ?)`);
                    
                    req.files.forEach(file => {
                        const fileId = Date.now().toString() + Math.floor(Math.random() * 1000).toString();
                        stmtAttachment.run([fileId, id, file.path, file.originalname]);
                        stmtAttachmentFts.run([id, file.originalname]);
                    });
                    stmtAttachment.finalize();
                    stmtAttachmentFts.finalize();
                }

                db.run(`COMMIT`, (commitErr) => {
                    if (commitErr) {
                        return res.status(500).json({ error: commitErr.message });
                    }
                    res.json({ id: id, status: 'success' });
                });
            }
        });
        
        stmtPost.finalize();
        stmtFts.finalize();
    });
});

// DELETE /api/posts/:id - Delete a post and its associated files
app.delete('/api/posts/:id', (req, res) => {
    const { id } = req.params;

    // First, find all associated attachments to delete them from the filesystem
    db.all(`SELECT id, filepath FROM attachments WHERE post_id = ?`, [id], (err, attachments) => {
        if (err) return res.status(500).json({ error: err.message });

        db.serialize(() => {
            db.run(`BEGIN TRANSACTION`);

            // Delete from all tables
            db.run(`DELETE FROM posts WHERE id = ?`, [id]);
            db.run(`DELETE FROM posts_fts WHERE id = ?`, [id]);
            db.run(`DELETE FROM attachments WHERE post_id = ?`, [id]);
            db.run(`DELETE FROM attachments_fts WHERE post_id = ?`, [id]);

            db.run(`COMMIT`, (commitErr) => {
                if (commitErr) {
                    return res.status(500).json({ error: commitErr.message });
                }

                // If commit is successful, delete physical files
                if (attachments && attachments.length > 0) {
                    attachments.forEach(att => {
                        if (att.filepath && fs.existsSync(att.filepath)) {
                            // Only delete if it's in our new uploads directory to be safe with older migrated data
                            // migrated data might be shared or in a different dir '情ＳＹＳフォーラム_0-4608'
                            if (att.filepath.includes(uploadDir)) {
                                try {
                                    fs.unlinkSync(att.filepath);
                                } catch (e) {
                                    console.error(`Failed to delete file: ${att.filepath}`, e);
                                }
                            }
                        }
                    });
                }

                res.json({ status: 'success', deleted_id: id });
            });
        });
    });
});

// Serve the React frontend statics in production-like environments
const clientDistPath = path.join(__dirname, '../client/dist');
app.use(express.static(clientDistPath));

// For any other routes, send back the React index.html
app.get('/{*path}', (req, res) => {
    res.sendFile(path.join(clientDistPath, 'index.html'));
});

// Use the PORT environment variable provided by Render, or 3000 locally
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`API Server is running on port ${PORT}`);
});
