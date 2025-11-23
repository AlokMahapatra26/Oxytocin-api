import express, { Request, Response } from 'express';
import cors from 'cors';
import axios from 'axios';

const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

interface ProxyRequest {
    url: string;
    method: string;
    headers?: Record<string, string>;
    body?: any;
    params?: Record<string, string>;
}

app.post('/api/proxy', async (req: Request, res: Response) => {
    try {
        const { url, method, headers, body, params }: ProxyRequest = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        const startTime = Date.now();

        const response = await axios({
            url,
            method: method || 'GET',
            headers: headers || {},
            data: body,
            params: params,
            validateStatus: () => true,
        });

        const endTime = Date.now();
        const duration = endTime - startTime;

        res.json({
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
            data: response.data,
            duration,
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
