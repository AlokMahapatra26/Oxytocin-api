import express, { Request, Response } from 'express';
import cors from 'cors';
import axios from 'axios';
import dotenv from 'dotenv';
dotenv.config();
import { db } from './db';
import { collections, folders, requests, users } from './db/schema';
import { eq, and, isNull } from 'drizzle-orm';


console.log('DB URL from env:', process.env.DATABASE_URL);

if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL environment variable is not set');
}

const app = express();
const PORT = process.env.PORT || 5000;

app.use(
  cors({
    origin: "https://oxytocin-client.vercel.app",
    credentials: true
  })
);
app.use(express.json());

// Middleware to verify user
const verifyUser = async (req: Request, res: Response, next: any) => {
    const userId = req.headers['x-user-id'] as string;

    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    req.userId = userId;

    // Ensure user exists in database
    const existingUser = await db.select().from(users).where(eq(users.id, userId)).limit(1);

    if (existingUser.length === 0) {
        const email = req.headers['x-user-email'] as string || 'unknown@email.com';
        const displayName = req.headers['x-user-name'] as string || null;

        await db.insert(users).values({
            id: userId,
            email,
            displayName,
        }).onConflictDoNothing();
    }

    next();
};

// API Proxy endpoint
app.post('/api/proxy', async (req: Request, res: Response) => {
    try {
        const { url, method, headers, body, params, auth }: any = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        const startTime = Date.now();

        const finalHeaders: Record<string, string> = { ...headers };

        if (auth) {
            if (auth.type === 'bearer' && auth.bearer?.token) {
                finalHeaders['Authorization'] = `Bearer ${auth.bearer.token}`;
            } else if (auth.type === 'basic' && auth.basic?.username && auth.basic?.password) {
                const credentials = Buffer.from(
                    `${auth.basic.username}:${auth.basic.password}`
                ).toString('base64');
                finalHeaders['Authorization'] = `Basic ${credentials}`;
            } else if (auth.type === 'apikey' && auth.apikey?.key && auth.apikey?.value) {
                if (auth.apikey.addTo === 'header') {
                    finalHeaders[auth.apikey.key] = auth.apikey.value;
                }
            }
        }

        const finalParams = { ...params };
        if (auth?.type === 'apikey' && auth.apikey?.addTo === 'query') {
            finalParams[auth.apikey.key] = auth.apikey.value;
        }

        const response = await axios({
            url,
            method: method || 'GET',
            headers: finalHeaders,
            data: body,
            params: finalParams,
            validateStatus: () => true,
        });

        const endTime = Date.now();
        const duration = endTime - startTime;
        const cookies = response.headers['set-cookie'] || [];

        res.json({
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
            data: response.data,
            duration,
            cookies,
        });
    } catch (error: any) {
        res.status(500).json({
            error: error.message,
            details: error.response?.data || null,
        });
    }
});

app.get("/", (req, res) => {
  res.send("Server is OK");
});

// Get all collections for user
app.get('/api/collections', verifyUser, async (req: Request, res: Response) => {
    try {
        const userCollections = await db
            .select()
            .from(collections)
            .where(eq(collections.userId, req.userId!));

        const collectionsWithData = await Promise.all(
            userCollections.map(async (collection) => {
                const collectionFolders = await db
                    .select()
                    .from(folders)
                    .where(eq(folders.collectionId, collection.id));

                const foldersWithRequests = await Promise.all(
                    collectionFolders.map(async (folder) => {
                        const folderRequests = await db
                            .select()
                            .from(requests)
                            .where(eq(requests.folderId, folder.id));

                        return {
                            id: folder.id.toString(),
                            name: folder.name,
                            requests: folderRequests.map(r => ({
                                id: r.id.toString(),
                                name: r.name,
                                method: r.method,
                                url: r.url,
                                headers: r.headers as any,
                                queryParams: r.queryParams as any,
                                body: r.body || '',
                                bodyType: r.bodyType as 'json' | 'raw',
                                auth: r.auth as any,
                            })),
                        };
                    })
                );

                const collectionRequests = await db
                    .select()
                    .from(requests)
                    .where(and(
                        eq(requests.collectionId, collection.id),
                        isNull(requests.folderId)
                    ));

                return {
                    id: collection.id.toString(),
                    name: collection.name,
                    folders: foldersWithRequests,
                    requests: collectionRequests.map(r => ({
                        id: r.id.toString(),
                        name: r.name,
                        method: r.method,
                        url: r.url,
                        headers: r.headers as any,
                        queryParams: r.queryParams as any,
                        body: r.body || '',
                        bodyType: r.bodyType as 'json' | 'raw',
                        auth: r.auth as any,
                    })),
                };
            })
        );

        res.json(collectionsWithData);
    } catch (error: any) {
        console.error('Error fetching collections:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Create collection
app.post('/api/collections', verifyUser, async (req: Request, res: Response) => {
    try {
        const { name } = req.body;
        const [newCollection] = await db
            .insert(collections)
            .values({ userId: req.userId!, name })
            .returning();

        res.json({
            id: newCollection.id.toString(),
            name: newCollection.name,
            folders: [],
            requests: [],
        });
    } catch (error: any) {
        console.error('Error creating collection:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Delete collection
app.delete('/api/collections/:id', verifyUser, async (req: Request, res: Response) => {
    try {
        await db
            .delete(collections)
            .where(and(
                eq(collections.id, parseInt(req.params.id)),
                eq(collections.userId, req.userId!)
            ));
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Rename collection
app.patch('/api/collections/:id', verifyUser, async (req: Request, res: Response) => {
    try {
        const { name } = req.body;
        await db
            .update(collections)
            .set({ name, updatedAt: new Date() })
            .where(and(
                eq(collections.id, parseInt(req.params.id)),
                eq(collections.userId, req.userId!)
            ));
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Create folder
app.post('/api/folders', verifyUser, async (req: Request, res: Response) => {
    try {
        const { collectionId, name } = req.body;
        const [newFolder] = await db
            .insert(folders)
            .values({ collectionId: parseInt(collectionId), name })
            .returning();

        res.json({
            id: newFolder.id.toString(),
            name: newFolder.name,
            requests: [],
        });
    } catch (error: any) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Delete folder
app.delete('/api/folders/:id', verifyUser, async (req: Request, res: Response) => {
    try {
        await db.delete(folders).where(eq(folders.id, parseInt(req.params.id)));
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Rename folder
app.patch('/api/folders/:id', verifyUser, async (req: Request, res: Response) => {
    try {
        const { name } = req.body;
        await db.update(folders).set({ name }).where(eq(folders.id, parseInt(req.params.id)));
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Create request
app.post('/api/requests', verifyUser, async (req: Request, res: Response) => {
    try {
        const { collectionId, folderId, ...requestData } = req.body;
        const [newRequest] = await db
            .insert(requests)
            .values({
                collectionId: collectionId ? parseInt(collectionId) : null,
                folderId: folderId ? parseInt(folderId) : null,
                ...requestData,
            })
            .returning();

        res.json({
            id: newRequest.id.toString(),
            name: newRequest.name,
            method: newRequest.method,
            url: newRequest.url,
            headers: newRequest.headers,
            queryParams: newRequest.queryParams,
            body: newRequest.body,
            bodyType: newRequest.bodyType,
            auth: newRequest.auth,
        });
    } catch (error: any) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update request
app.patch('/api/requests/:id', verifyUser, async (req: Request, res: Response) => {
    try {
        const updates = req.body;
        await db
            .update(requests)
            .set({ ...updates, updatedAt: new Date() })
            .where(eq(requests.id, parseInt(req.params.id)));
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Delete request
app.delete('/api/requests/:id', verifyUser, async (req: Request, res: Response) => {
    try {
        await db.delete(requests).where(eq(requests.id, parseInt(req.params.id)));
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Rename request
app.patch('/api/requests/:id/rename', verifyUser, async (req: Request, res: Response) => {
    try {
        const { name } = req.body;
        await db
            .update(requests)
            .set({ name, updatedAt: new Date() })
            .where(eq(requests.id, parseInt(req.params.id)));
        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});

declare global {
    namespace Express {
        interface Request {
            userId?: string;
        }
    }
}
