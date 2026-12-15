import mongoose from "mongoose";
import contentModel from "../../models/content.model.js";
import collectionModel from "../../models/collection.model.js";

import type{Request,Response} from "express";
import linkModel from "../../models/link.model.js";
import { hash } from "../../utils/hashingLink.util.js";
import { toWebLink } from "../../utils/validateLink.util.js";
import { addContentSchema, checkSimilarSchema, deleteManyContentSchema, importDriveFolderSchema } from "../../validators/content.validator.js";
import userModel from "../../models/user.model.js";
import reminderModel from "../../models/reminder.model.js";
import { extractDriveFolderId, fetchDriveFolderFiles } from "../../utils/googleDrive.util.js";
import { buildEmbeddingText, cosineSimilarity, generateEmbedding, normalizeUrlForMatch } from "../../utils/embedding.util.js";
import { safeFetch } from "../../utils/safeUrl.util.js";

export const addContent=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        }

        const parsed=addContentSchema.safeParse(req.body);

        if(!parsed.success){
            return res.status(400).json({
                message:parsed.error.issues[0]?.message ?? "Invalid input"
            })
        };

        // typed + trimmed, unknown fields like tags are dropped
        const {link,type,title,description,collectionId}=parsed.data;

        const webLink=toWebLink(link);

        if(!webLink){
            return res.status(400).json({
                message:"Provide a valid web link (http or https)"
            })
        };

        // only check ownership when a collection is given
        if(collectionId!==null){
            const collectionExists=await collectionModel.exists({_id:collectionId,userId});

            if(!collectionExists){
                return res.status(404).json({
                    message:"Collection not Found"
                })
            };
        };

        let resolvedType = type;
        const linkLower = (link || "").toLowerCase();
        const titleLower = (title || "").toLowerCase();
        if (
            resolvedType === "article" &&
            (
                linkLower.includes(".pdf") ||
                linkLower.includes("/pdf") ||
                linkLower.includes("arxiv.org/pdf") ||
                linkLower.includes("arxiv.org/abs") ||
                linkLower.includes("drive.google.com") ||
                linkLower.includes("docs.google.com") ||
                linkLower.includes("format=pdf") ||
                linkLower.includes("download=pdf") ||
                linkLower.includes("type=pdf") ||
                linkLower.includes("openreview.net/pdf") ||
                titleLower.endsWith(".pdf") ||
                titleLower.includes(".pdf")
            )
        ) {
            resolvedType = "pdf";
        }

        let embedding:number[]=[];
        try {
            embedding=await generateEmbedding(buildEmbeddingText(title,description));
        } catch (embErr) {
            console.error("addContent embedding failed",embErr);
        };

        const content = await contentModel.create({
            link: webLink,
            type: resolvedType,
            title,
            description,
            embedding,
            userId,
            collectionId
        });

        return res.status(201).json({
            message:"Content created SuccessFully",
            content
        });
    } catch (error) {
        console.error("addContent content:", error);
         if(error instanceof mongoose.mongo.MongoServerError && error.code===11000) {
            return res.status(409).json({
                message: "You have already saved this link to your vault."
            });
        }
        return res.status(500).json({
            message: "Failed to create content"
        });
    }
};

// updating the content (title, description, or which collection it is in)
export const updateContent=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;
        const contentId=req.params.contentId;
        const {title,description,collectionId,isFavourite}=req.body;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        if(!contentId || !mongoose.isValidObjectId(contentId)){
            return res.status(400).json({
                message:"Provide valid Content ID"
            })
        };

        // only the fields that are sent go in here
        const update:{title?:string; description?:string; collectionId?:string|null; isFavourite?:boolean; embedding?:number[]}={};

        if(title!==undefined){
            if(typeof title!=="string" || !title.trim()){
                return res.status(400).json({
                    message:"Title must be a non-empty string"
                })
            };
            update.title=title.trim();
        };

        if(description!==undefined){
            if(typeof description!=="string"){
                return res.status(400).json({
                    message:"Description must be a string"
                })
            };
            update.description=description;
        };

        // null -> move back to "All content", string -> move into that collection
        if(collectionId!==undefined){
            if(collectionId!==null){
                if(typeof collectionId!=="string" || !mongoose.isValidObjectId(collectionId)){
                    return res.status(400).json({
                        message:"Provide valid Collection ID"
                    })
                };

                const collectionExists=await collectionModel.exists({_id:collectionId,userId});

                if(!collectionExists){
                    return res.status(404).json({
                        message:"collection not found"
                    })
                };
            };
            update.collectionId=collectionId;
        };

        if(isFavourite!==undefined){
            if(typeof isFavourite!=="boolean"){
                return res.status(400).json({
                    message:"isFavourite must be true or false"
                })
            };
            update.isFavourite=isFavourite;
        };

        if(Object.keys(update).length===0){
            return res.status(400).json({
                message:"Nothing to update"
            })
        };

        if(update.title!==undefined || update.description!==undefined){
            const existing=await contentModel.findOne({_id:contentId,userId}).select("title description");
            if(!existing){
                return res.status(404).json({
                    message:"content not found"
                })
            };
            try {
                const nextTitle=update.title ?? existing.title;
                const nextDesc=update.description ?? existing.description;
                update.embedding=await generateEmbedding(buildEmbeddingText(nextTitle,nextDesc));
            } catch (embErr) {
                console.error("updateContent embedding failed",embErr);
            };
        };

        const content=await contentModel.findOneAndUpdate(
            {_id:contentId,userId},
            {$set:update},
            {returnDocument:"after",runValidators:true}
        );

        if(!content){
            return res.status(404).json({
                message:"content not found"
            })
        };

        return res.status(200).json({
            message:"Content updated Successfully",
            content
        })
    } catch (error) {
        // same link already saved in the collection it is being moved into (unique index on userId + link + collectionId)
        if(error instanceof mongoose.mongo.MongoServerError && error.code===11000){
            return res.status(409).json({
                message:"This link is already saved in that collection"
            })
        };
        console.error("updateContent failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// displays the content on the screen (all of it, or only one collection's)
export const fetchContent=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;
        const {collectionId}=req.query;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        // always only this user's content
        const filter:{userId:string; collectionId?:string}={userId};

        // ?collectionId=<id> -> only that collection's content
        if(collectionId!==undefined){
            if(typeof collectionId!=="string" || !mongoose.isValidObjectId(collectionId)){
                return res.status(400).json({
                    message:"Provide valid Collection ID"
                })
            };
            filter.collectionId=collectionId;
        };

        // newest first so newly added items appear at the top
        const content=await contentModel.find(filter).sort({ _id: -1 }).populate("userId","username");

        return res.status(200).json({
            message:"Here is your content",
            content
        })
    } catch (error) {
        console.error("fetchContent failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

export const deleteContent=async(req:Request,res:Response)=>{
    try {

        const userId=req.userId;
        const contentId=req.params.contentId;

        if(!userId ){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        if (!contentId || !mongoose.isValidObjectId(contentId)){
            return res.status(400).json({
                message:"Provide valid Content ID !!"
            });
        }

        const result= await contentModel.deleteOne({
            _id:contentId,
            userId,
            
        });

        if(result.deletedCount===0){
            return res.status(404).json({
                message:"content not found"
            })
        }

        // the note is gone, so its reminders must not fire
        await reminderModel.deleteMany({contentId,userId});


        return res.status(200).json({
            message:"Content Deleted Successfully",
        });
     } catch (error) {
        console.error("deletedContent failed",error);
        return res.status(500).json({
            message:`Internal Server Error`
        })
        
    }

};

export const shareContent=async(req:Request,res:Response)=>{
    try {

        const userId=req.userId

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        }

        // req.body is undefined when no body is sent
        const {share}=req.body ?? {};
        if(typeof share !=="boolean"){
            return res.status(400).json({
                message:"share must be true or false"
            })
        }

        if( share===true){
        
        const existingLink=await linkModel.findOne({
            userId,
        })

        // user can not share multiple links so , that is why , 

        if(existingLink){
            return res.status(200).json({
                message:"here is your Link",
                link:`/share/${existingLink.hash}`
            })
        }

        const shareHash=hash(10);

        
           const link=await linkModel.create({
                hash:shareHash,
                userId
            })

            return res.status(201).json({
                message: "Share link created successfully",
                link: `/share/${link.hash}`
            });
        }
    
    else{
            await linkModel.deleteOne({
                userId
            })
            return res.status(200).json({
            message:"Sharing turned off",
           
        })
        }
    } catch (error) {
        console.error("shareContent failed",error);

        return res.status(500).json({
            message: "Internal server error"
        });
        
    }

};

export const fetchSharedContent=async(req:Request,res:Response)=>{
    try {
        const hash=req.params.shareLink;

        if(!hash){
            return res.status(400).json({
                message:"Provide the proper params"
            })
        }
        
        const link=await linkModel.findOne({
            hash
         });
         

            if(!link){
               return res.status(404).json({
                    message:"Share Link not Found"
                })
            };
                     // i also want user Info;

            const user=await userModel.findOne({
                _id:link.userId
            }).select("username");

            

            if(!user){
                return res.status(404).json({
                    message:"User not Found"
                })
            }
            

            // now we have got the link , now i want the load the content of the user 
            //for other users


            const content = await contentModel.find({
                userId: link.userId,
                type: { $ne: "shared_brain" }
            }).sort({ _id: -1 }).select(" link type title description");
          
           
      return res.status(200).json({
    message:"Here is the shared brain",
    username:user.username,
    content
});
} catch (error) {
        console.error("fetchSharedContent failed",error);
           return res.status(500).json({
            message: "Internal server error"
        });
        
    }

};


// deletes all the notes the user selected, in one go
export const deleteManyContent=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        // also handles a missing body (req.body is undefined in Express 5)
        const parsed=deleteManyContentSchema.safeParse(req.body);

        if(!parsed.success){
            return res.status(400).json({
                message:parsed.error.issues[0]?.message ?? "Invalid input"
            })
        };

        // same note selected twice → count it once
        const ids=[...new Set(parsed.data.ids)];

        // userId in the filter: another user's ids never match, so they can't be deleted
        const result=await contentModel.deleteMany({
            _id:{$in:ids},
            userId
        });

        if(result.deletedCount===0){
            return res.status(404).json({
                message:"No notes found"
            })
        };

        await reminderModel.deleteMany({contentId:{$in:ids},userId});

        return res.status(200).json({
            message:"Notes deleted Successfully",
            deletedCount:result.deletedCount
        })
    } catch (error) {
        console.error("deleteManyContent failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};
/*-----------------------------------------------------------------------------------*/

// from here rohit PR logic begins

// decodeURIComponent throws on a broken "%" like "%ZZ", so fall back to the raw text
const safeDecode=(text:string):string=>{
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
};

// youtube's official oEmbed: small json with the video title, channel and thumbnail, null if it fails
async function fetchYouTubeOembed(videoUrl:string):Promise<{title:string; author:string; thumbnail:string}|null>{
    try {
        const response=await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(videoUrl)}`,{signal:AbortSignal.timeout(5000)});
        if(!response.ok){
            return null;
        };
        // outside data: check every field before using it
        const data:unknown=await response.json();
        if(typeof data!=="object" || data===null || !("title" in data) || typeof data.title!=="string"){
            return null;
        };
        const author="author_name" in data && typeof data.author_name==="string" ? data.author_name : "";
        const thumbnail="thumbnail_url" in data && typeof data.thumbnail_url==="string" ? data.thumbnail_url : "";
        return {title:data.title,author,thumbnail};
    } catch {
        return null;
    }
};

export const fetchMetadata = async (req: Request, res: Response) => {
    try {
        const urlStr=req.query.url;
        // ?url=a&url=b arrives as an array, so check the type
        if(typeof urlStr!=="string" || !urlStr.trim()){
            return res.status(400).json({
                message:"URL is required"
            })
        };

        const targetUrl = urlStr.startsWith("http") ? urlStr : `https://${urlStr}`;
        const parsedUrl = new URL(targetUrl);
        const favicon = `https://www.google.com/s2/favicons?domain=${parsedUrl.hostname}&sz=64`;

        // Check if URL is a direct PDF or Google Drive/arXiv document link
        const pathParts = parsedUrl.pathname.split("/").filter(Boolean);
        const lastSegment = pathParts[pathParts.length - 1] || "";
        const isPdfUrl = 
            targetUrl.toLowerCase().includes(".pdf") || 
            lastSegment.toLowerCase().endsWith(".pdf") ||
            targetUrl.toLowerCase().includes("arxiv.org/pdf") ||
            targetUrl.toLowerCase().includes("arxiv.org/abs") ||
            targetUrl.toLowerCase().includes("openreview.net/pdf") ||
            targetUrl.toLowerCase().includes("format=pdf") ||
            targetUrl.toLowerCase().includes("download=pdf") ||
            targetUrl.toLowerCase().includes("type=pdf");

        const isGoogleDriveDoc = parsedUrl.hostname.includes("drive.google.com") || parsedUrl.hostname.includes("docs.google.com");

        if (isPdfUrl || isGoogleDriveDoc) {
            let cleanName = lastSegment ? safeDecode(lastSegment) : `PDF Document (${parsedUrl.hostname})`;
            let driveImage = "";

            if (isGoogleDriveDoc) {
                const gdMatch = targetUrl.match(/(?:drive\.google\.com\/file\/d\/|drive\.google\.com\/.*[?&]id=)([a-zA-Z0-9_-]+)/);
                if (gdMatch && gdMatch[1]) {
                    driveImage = `https://drive.google.com/thumbnail?id=${gdMatch[1]}&sz=w800`;
                }
                cleanName = cleanName === "view" || !cleanName ? "Google Drive PDF Document" : cleanName;
            }

            return res.status(200).json({
                title: cleanName,
                description: "PDF Document",
                image: driveImage,
                favicon,
                domain: parsedUrl.hostname,
                isPdf: true,
                type: "pdf"
            });
        }

        // youtube pages are ~1.5 MB and slow (often past the 8s timeout), so ask the small oEmbed api instead
        const isYouTube=/(^|\.)youtube\.com$/.test(parsedUrl.hostname) || parsedUrl.hostname==="youtu.be";
        if(isYouTube){
            const video=await fetchYouTubeOembed(targetUrl);
            if(video){
                return res.status(200).json({
                    title:video.title,
                    description:video.author ? `by ${video.author}` : "",
                    image:video.thumbnail,
                    favicon,
                    domain:parsedUrl.hostname,
                    isPdf:false,
                    type:"youtube"
                })
            };
        };

        const response=await safeFetch(targetUrl,{
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf;q=0.8,*/*;q=0.8",
                "Accept-Language": "en-US,en;q=0.5"
            },
            signal:AbortSignal.timeout(8000)
        },true);

        // private/local address, or a redirect to one
        if(!response){
            return res.status(400).json({
                message:"This link can't be previewed"
            })
        };

        const contentTypeHeader = response.headers.get("content-type") || "";
        if (contentTypeHeader.includes("application/pdf")) {
            const cleanName = lastSegment ? safeDecode(lastSegment) : `PDF Document (${parsedUrl.hostname})`;
            return res.status(200).json({
                title: cleanName,
                description: "PDF Document",
                image: "",
                favicon,
                domain: parsedUrl.hostname,
                isPdf: true,
                type: "pdf"
            });
        }

        const html = await response.text();

        // Helper: extract meta tag content (handles both property and name, and both attribute orderings)
        const getMetaContent = (property: string): string | null => {
            const p1 = new RegExp(`<meta[^>]*?(?:property|name)\\s*=\\s*["']${property}["'][^>]*?content\\s*=\\s*["']([^"']+)["']`, 'i');
            const p2 = new RegExp(`<meta[^>]*?content\\s*=\\s*["']([^"']+)["'][^>]*?(?:property|name)\\s*=\\s*["']${property}["']`, 'i');
            const match = html.match(p1) || html.match(p2);
            return (match && match[1]) ? match[1].trim() : null;
        };

        // Title extraction: try OG, then twitter, then <title> tag
        const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const rawTitle = getMetaContent("og:title") 
            || getMetaContent("twitter:title") 
            || (titleMatch && titleMatch[1] ? titleMatch[1].replace(/\s+/g, ' ').trim() : null);
        
        const isChallengePage =
            !response.ok ||
            Boolean(response.headers.get("cf-mitigated")) ||
            html.includes("cdn-cgi/challenge-platform") ||
            /^(just a moment|attention required|access denied|verify you are human)/i.test(rawTitle ?? "");

        const cleanSlug = lastSegment
            ? safeDecode(lastSegment).replace(/[-_]+/g, " ").trim()
            : "";
        const cleanHost = parsedUrl.hostname.replace(/^www\./, "");
        const fallbackTitle = cleanSlug ? `${cleanSlug} (${cleanHost})` : cleanHost;

        const title = !isChallengePage && rawTitle
            ? rawTitle.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
            : fallbackTitle;

        const description = isChallengePage
            ? ""
            : (getMetaContent("og:description") || getMetaContent("twitter:description") || getMetaContent("description") || "");

        // Image: resolve relative URLs to absolute
        let image = isChallengePage
            ? ""
            : (getMetaContent("og:image") || getMetaContent("twitter:image") || getMetaContent("twitter:image:src") || "");
        if (image && !image.startsWith("http")) {
            if (image.startsWith("//")) {
                image = `https:${image}`;
            } else {
                image = new URL(image, targetUrl).href;
            }
        }

        const isDetectedPdf = title.toLowerCase().includes(".pdf") || description.toLowerCase().includes("pdf document");

        return res.status(200).json({
            title,
            description: description.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'),
            image,
            favicon,
            domain: parsedUrl.hostname,
            isPdf: isDetectedPdf,
            type: isDetectedPdf ? "pdf" : "article"
        });
    } catch (error) {
        console.error("Fetch metadata error:", error);
        const fallbackDomain = (() => {
            try { return new URL(req.query.url as string).hostname; } catch { return ""; }
        })();
        const fallbackPath = (() => {
            try { 
                const p = new URL(req.query.url as string).pathname.split("/").filter(Boolean);
                return p[p.length - 1] || "";
            } catch { return ""; }
        })();
        return res.status(200).json({
            title: fallbackPath ? safeDecode(fallbackPath) : (fallbackDomain || "Saved PDF / Link"),
            description: "PDF Document",
            image: "",
            favicon: fallbackDomain ? `https://www.google.com/s2/favicons?domain=${fallbackDomain}&sz=64` : "",
            domain: fallbackDomain
        });
    }
};

// Save / clone an entire shared brain (all cards and collections) into the user's vault
export const saveSharedBrainContent = async (req: Request, res: Response) => {
    try {
        const userId = req.userId;
        if (!userId) {
            return res.status(401).json({ message: "Unauthorized" });
        }

        const shareLink = req.params.shareLink;
        if (!shareLink) {
            return res.status(400).json({ message: "Provide a valid share link" });
        }

        const link = await linkModel.findOne({ hash: shareLink });
        if (!link) {
            return res.status(404).json({ message: "Brain collection not found or link is private." });
        }

        const ownerUser = await userModel.findById(link.userId).select("username");
        if (!ownerUser) {
            return res.status(404).json({ message: "Owner user not found" });
        }

        const ownerUserId = link.userId;
        const targetUserId = new mongoose.Types.ObjectId(userId);

        // If user is owner saving their own brain:
        if (ownerUserId.toString() === userId.toString()) {
            return res.status(200).json({
                message: "This is your own brain! All memories are already in your vault.",
                isOwner: true,
                savedCount: 0
            });
        }

        // 1. Prevent duplicate saves: check if user already saved this brain
        const existingBrainEntry = await contentModel.findOne({
            userId: targetUserId,
            type: "shared_brain",
            $or: [
                { link: `/share/${shareLink}` },
                { link: { $regex: new RegExp(`share/${shareLink}$`) } },
                { title: `${ownerUser.username}'s Brain` }
            ]
        });

        if (existingBrainEntry) {
            return res.status(200).json({
                message: `${ownerUser.username}'s Brain is already in your shared brains!`,
                alreadySaved: true,
                savedCount: 0
            });
        }

        // 2. Create the single "shared_brain" connection entry
        await contentModel.create({
            userId: targetUserId,
            type: "shared_brain",
            title: `${ownerUser.username}'s Brain`,
            link: `/share/${shareLink}`,
            description: `Public Knowledge Collection shared by ${ownerUser.username}`,
            tags: []
        });

        // 2. Fetch all memories belonging to the shared user (excluding shared_brain pointers)
        const sourceContents = await contentModel.find({
            userId: ownerUserId,
            type: { $ne: "shared_brain" }
        }).sort({ _id: 1 });

        // Map original collectionIds to new/existing collectionIds for the target user
        const collectionMap = new Map<string, mongoose.Types.ObjectId>();

        let clonedCount = 0;
        for (const item of sourceContents) {
            try {
                let targetCollectionId: mongoose.Types.ObjectId | null = null;

                if (item.collectionId) {
                    const sourceColIdStr = item.collectionId.toString();
                    if (collectionMap.has(sourceColIdStr)) {
                        targetCollectionId = collectionMap.get(sourceColIdStr)!;
                    } else {
                        const sourceCol = await collectionModel.findById(item.collectionId);
                        if (sourceCol) {
                            let targetCol = await collectionModel.findOne({
                                userId: targetUserId,
                                title: sourceCol.title
                            });
                            if (!targetCol) {
                                targetCol = await collectionModel.create({
                                    userId: targetUserId,
                                    title: sourceCol.title,
                                    icon: sourceCol.icon || "📁"
                                });
                            }
                            targetCollectionId = targetCol._id as mongoose.Types.ObjectId;
                            collectionMap.set(sourceColIdStr, targetCol._id as mongoose.Types.ObjectId);
                        }
                    }
                }

                // Check if user already has this link saved in this collection or general vault
                const existing = await contentModel.findOne({
                    userId: targetUserId,
                    link: item.link,
                    collectionId: targetCollectionId
                });

                if (!existing) {
                    await contentModel.create({
                        userId: targetUserId,
                        link: item.link,
                        type: item.type,
                        title: item.title,
                        description: item.description || "",
                        tags: item.tags || [],
                        collectionId: targetCollectionId
                    });
                    clonedCount++;
                }
            } catch (err) {
                console.error("Error cloning memory from shared brain:", err);
            }
        }

        const message = clonedCount > 0
            ? `Saved ${ownerUser.username}'s Brain with ${clonedCount} memories to your vault! 🎉`
            : `All memories from ${ownerUser.username}'s Brain are already up to date in your vault!`;

        return res.status(200).json({
            message,
            savedCount: clonedCount,
            totalSourceItems: sourceContents.length
        });
    } catch (error) {
        console.error("saveSharedBrainContent failed", error);
        return res.status(500).json({ message: "Internal server error" });
    }
};

/**
 * Ingests an entire Google Drive folder (and nested subfolders) into Memora,
 * automatically creating a dedicated Collection and mapping all files to memories.
 */
export const importDriveFolder = async (req: Request, res: Response) => {
    try {
        const userId = req.userId;
        if (!userId) {
            return res.status(401).json({ message: "Unauthorized" });
        }

        const parsed = importDriveFolderSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({
                message: parsed.error.issues[0]?.message ?? "Invalid input"
            });
        }

        const { url, collectionId, collectionTitle, apiKey, maxDepth } = parsed.data;

        const folderId = extractDriveFolderId(url);
        if (!folderId) {
            return res.status(400).json({
                message: "Invalid Google Drive folder link. Please provide a link formatted as https://drive.google.com/drive/folders/YOUR_FOLDER_ID"
            });
        }

        // Fetch folder contents (supports both zero-API-key public scraping and official Drive API v3)
        const driveResult = await fetchDriveFolderFiles(folderId, apiKey, maxDepth);

        let collection = null;
        let resolvedTitle = collectionTitle || driveResult.folderName || "Google Drive Folder";

        if (collectionId) {
            collection = await collectionModel.findOne({ _id: collectionId, userId });
            if (!collection) {
                return res.status(404).json({
                    message: "Target collection not found"
                });
            }
            resolvedTitle = collection.title;
        } else {
            // 1. Create or find root Collection for this folder
            collection = await collectionModel.findOne({
                userId,
                title: resolvedTitle,
                parentId: null
            });

            if (!collection) {
                collection = await collectionModel.create({
                    userId,
                    title: resolvedTitle,
                    icon: "📁",
                    parentId: null
                });
            }
        }

        const rootCollectionId = collection._id as mongoose.Types.ObjectId;

        // 2. Map folder paths to Collection ObjectIds
        const pathMap = new Map<string, mongoose.Types.ObjectId>();
        pathMap.set("", rootCollectionId);

        // Sort folders by depth so parent folders are created before their children
        const sortedFolders = (driveResult.folders || []).slice().sort((a, b) => {
            const depthA = a.path.split("/").length;
            const depthB = b.path.split("/").length;
            return depthA - depthB;
        });

        for (const folder of sortedFolders) {
            const parentColId = pathMap.get(folder.parentPath) || rootCollectionId;
            let subCol = await collectionModel.findOne({
                userId,
                title: folder.name,
                parentId: parentColId
            });

            if (!subCol) {
                subCol = await collectionModel.create({
                    userId,
                    title: folder.name,
                    icon: "📁",
                    parentId: parentColId
                });
            }

            pathMap.set(folder.path, subCol._id as mongoose.Types.ObjectId);
        }

        // 3. Collect existing memories across all touched collections to deduplicate
        const allCollectionIds = Array.from(pathMap.values());
        const existingDocs = await contentModel.find({
            userId,
            collectionId: { $in: allCollectionIds }
        }).select("link collectionId").lean();

        const existingSet = new Set(existingDocs.map((d) => `${d.collectionId?.toString() ?? ""}:${d.link}`));
        const seenInBatch = new Set<string>();
        const docsToInsert = [];
        let skippedCount = 0;

        for (const file of driveResult.files) {
            const folderPath = (file.subfolderPath || "").replace(/\/$/, "");
            const targetCollectionId = pathMap.get(folderPath) || rootCollectionId;
            const dedupeKey = `${targetCollectionId.toString()}:${file.link}`;

            if (existingSet.has(dedupeKey) || seenInBatch.has(dedupeKey)) {
                skippedCount++;
                continue;
            }
            seenInBatch.add(dedupeKey);

            const description = folderPath 
                ? `Imported from Google Drive: ${resolvedTitle} / ${folderPath}`
                : `Imported from Google Drive Folder: ${resolvedTitle}`;

            docsToInsert.push({
                userId,
                link: file.link,
                type: file.type,
                title: file.name,
                description,
                tags: [],
                collectionId: targetCollectionId
            });
        }

        let insertedDocs: Array<{ _id: unknown; title: string; type: string; link: string }> = [];
        if (docsToInsert.length > 0) {
            try {
                const result = await contentModel.insertMany(docsToInsert, { ordered: false });
                insertedDocs = result;
            } catch (bulkErr: unknown) {
                if (bulkErr && typeof bulkErr === "object" && "insertedDocs" in bulkErr && Array.isArray((bulkErr as { insertedDocs: unknown[] }).insertedDocs)) {
                    insertedDocs = (bulkErr as { insertedDocs: Array<{ _id: unknown; title: string; type: string; link: string }> }).insertedDocs;
                } else {
                    console.error("importDriveFolder bulk insert partial error:", bulkErr);
                }
            }
        }

        const importedCount = insertedDocs.length;

        let message = "";
        if (importedCount > 0) {
            message = `Successfully imported ${importedCount} file${importedCount === 1 ? "" : "s"} across folder tree into "${resolvedTitle}"! 🎉`;
        } else if (skippedCount > 0) {
            message = `All ${skippedCount} file${skippedCount === 1 ? "" : "s"} in "${resolvedTitle}" are already in your vault!`;
        } else {
            message = `No files found to import in "${resolvedTitle}".`;
        }

        return res.status(200).json({
            message,
            collection,
            importedCount,
            skippedCount,
            totalFound: driveResult.files.length,
            subfoldersScanned: driveResult.subfolderCount,
            files: insertedDocs.map(d => ({
                _id: d._id,
                title: d.title,
                type: d.type,
                link: d.link
            }))
        });
    } catch (error: unknown) {
        console.error("importDriveFolder failed", error);
        const errMsg = error instanceof Error ? error.message : "Failed to import Google Drive folder";
        return res.status(400).json({
            message: errMsg.includes("404") || errMsg.includes("403") || errMsg.includes("permissions") || errMsg.includes("No files could be retrieved")
                ? errMsg
                : "Failed to import Google Drive folder. Please ensure the link is public ('Anyone with the link can view')."
        });
    }
};




const STOP_WORDS=new Set(["with","from","that","this","your","have","about","search","brave","google","youtube","video","tutorial","notes","for","and","the","in","of","to"]);

function extractKeywords(text:string):string[]{
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g," ")
        .split(/\s+/)
        .filter((w)=>w.length>=3 && !STOP_WORDS.has(w));
};

function computeTokenOverlapScore(queryText:string,targetText:string):number{
    const queryWords=Array.from(new Set(extractKeywords(queryText)));
    if(queryWords.length===0) return 0;

    const targetLower=targetText.toLowerCase();
    let hits=0;
    for(const word of queryWords){
        if(targetLower.includes(word)){
            hits++;
        };
    };

    if(hits===0) return 0;
    // ratio of query terms matched + small bonus for matching multiple distinct terms
    return Math.min(0.85,(hits/queryWords.length)*0.65+(hits>=2 ? 0.15 : 0));
};

// check if user already saved an exact or semantically similar bookmark
export const checkSimilarContent=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const parsed=checkSimilarSchema.safeParse(req.body);

        if(!parsed.success){
            return res.status(400).json({
                message:parsed.error.issues[0]?.message ?? "Invalid input"
            })
        };

        const {url,title,description}=parsed.data;
        const normalizedIncoming=url ? normalizeUrlForMatch(url) : "";
        const queryText=buildEmbeddingText(title,description);

        const [userItems,userCollections]=await Promise.all([
            contentModel
                .find({userId,type:{$ne:"shared_brain"}})
                .select("link type title description collectionId embedding"),
            collectionModel
                .find({userId})
                .select("_id title")
        ]);

        const colMap=new Map<string,string>();
        for(const col of userCollections){
            colMap.set(col._id.toString(),col.title);
        };

        let queryVector:number[]=[];
        try {
            queryVector=await generateEmbedding(queryText);
        } catch (embErr) {
            console.error("checkSimilarContent embedding failed",embErr);
        };

        const matches:{
            _id:mongoose.Types.ObjectId;
            title:string;
            link:string;
            type:string;
            collectionId:mongoose.Types.ObjectId | null;
            similarity:number;
            matchReason:"exact_url" | "semantic";
        }[]=[];

        for(const item of userItems){
            const isExactUrl=Boolean(normalizedIncoming && normalizeUrlForMatch(item.link)===normalizedIncoming);
            const semanticScore=cosineSimilarity(queryVector,item.embedding ?? []);
            const folderTitle=item.collectionId ? (colMap.get(item.collectionId.toString()) ?? "") : "";
            const keywordScore=computeTokenOverlapScore(
                queryText,
                `${item.title} ${item.description ?? ""} ${folderTitle}`
            );
            const combinedScore=Math.max(semanticScore,keywordScore,semanticScore>0 ? semanticScore+keywordScore*0.25 : 0);

            if(isExactUrl || combinedScore>=0.48){
                matches.push({
                    _id:item._id,
                    title:item.title,
                    link:item.link,
                    type:item.type,
                    collectionId:item.collectionId,
                    similarity:isExactUrl ? 1 : Number(Math.min(0.99,combinedScore).toFixed(3)),
                    matchReason:isExactUrl ? "exact_url" : "semantic"
                });
            };
        };

        matches.sort((a,b)=>b.similarity-a.similarity);
        const topMatches=matches.slice(0,3);

        return res.status(200).json({
            message:topMatches.length>0 ? "Similar bookmarks found" : "No similar bookmarks found",
            hasSimilar:topMatches.length>0,
            matches:topMatches
        });
    } catch (error) {
        console.error("checkSimilarContent failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// generate embeddings for existing bookmarks that don't have one yet (including folder name context)
export const backfillEmbeddings=async(req:Request,res:Response)=>{
    try {
        const userId=req.userId;

        if(!userId){
            return res.status(401).json({
                message:"Unauthorized"
            })
        };

        const [pending,userCollections]=await Promise.all([
            contentModel
                .find({
                    userId,
                    type:{$ne:"shared_brain"},
                    $or:[{embedding:{$exists:false}},{embedding:{$size:0}}]
                })
                .select("_id title description collectionId"),
            collectionModel
                .find({userId})
                .select("_id title")
        ]);

        const colMap=new Map<string,string>();
        for(const col of userCollections){
            colMap.set(col._id.toString(),col.title);
        };

        let updatedCount=0;

        for(const item of pending){
            const folderTitle=item.collectionId ? (colMap.get(item.collectionId.toString()) ?? "") : "";
            const enrichedTitle=folderTitle ? `${item.title} (${folderTitle})` : item.title;
            const vec=await generateEmbedding(buildEmbeddingText(enrichedTitle,item.description));
            if(vec.length>0){
                await contentModel.updateOne({_id:item._id,userId},{$set:{embedding:vec}});
                updatedCount++;
            };
        };

        return res.status(200).json({
            message:"Embeddings backfill complete",
            processed:pending.length,
            updated:updatedCount
        });
    } catch (error) {
        console.error("backfillEmbeddings failed",error);
        return res.status(500).json({
            message:"Internal server error"
        });
    }
};
