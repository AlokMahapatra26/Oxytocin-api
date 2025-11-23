import express, { Request, Response } from 'express';
import cors from 'cors';
import axios from 'axios';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.post('/api/proxy', async (req: Request, res: Response) => {
    try {
        const { url, method, headers, body, params, auth }: any = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        const startTime = Date.now();

        // Build headers with auth
        const finalHeaders: Record<string, string> = { ...headers };

        // Handle authentication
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

        // Build params with API key if needed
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

        // Extract cookies from set-cookie header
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

app.listen(PORT, () => {
    console.log(`Proxy server running on http://localhost:${PORT}`);
});
