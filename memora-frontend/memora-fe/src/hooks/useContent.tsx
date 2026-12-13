import axios from "axios";
import { useEffect, useState } from "react";
import { BACKEND_URL } from "../config";
import type { Content } from "../types/content";

export function useContent() {
    const [contents, setContents] = useState<Content[]>([]);
    const [loading, setLoading]   = useState(true);

    function refresh() {
        axios.get(`${BACKEND_URL}/api/v1/content/`, {
            headers: {
                Authorization: `Bearer ${localStorage.getItem("token")}`
            }
        })
        .then((response) => {
            const list: Content[] = response.data.content || [];
            // newest first: mongo _id starts with its creation time
            list.sort((a, b) => (a._id < b._id ? 1 : a._id > b._id ? -1 : 0));
            list.sort((a, b) => (b._id > a._id ? 1 : b._id < a._id ? -1 : 0));
            setContents(list);
        })
        .catch((err) => {
            console.error("Failed to fetch contents:", err);
        })
        .finally(() => {
            setLoading(false);
        });
    }

    useEffect(() => {
        refresh();
        const interval = setInterval(() => {
            refresh();
        }, 3 * 1000);

        return () => {
            clearInterval(interval);
        };
    }, []);

    // change one item on screen right away; the 3s refresh then confirms it from the server
    function patchLocal(id: string, changes: Partial<Content>) {
        setContents((prev) => prev.map((item) => (item._id === id ? { ...item, ...changes } : item)));
    }

    return { contents, refresh, loading, patchLocal };
}