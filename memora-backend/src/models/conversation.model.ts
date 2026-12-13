import mongoose from "mongoose";

export const chatRoles=["user","model"] as const;

interface conversationMessage {
    role:(typeof chatRoles)[number];
    text:string;
    createdAt:Date;
}

interface conversationSchemaBody {
    userId:mongoose.Types.ObjectId;
    // the card this chat is about, null = general chat
    contentId:mongoose.Types.ObjectId|null;
    title:string;
    messages:conversationMessage[];
}

const messageSchema=new mongoose.Schema<conversationMessage>({
    role:{type:String,enum:chatRoles,required:true},
    text:{type:String,required:true},
    createdAt:{type:Date,default:Date.now}
},
{
    _id:false
});

const conversationSchema=new mongoose.Schema<conversationSchemaBody>({
    userId:{type:mongoose.Schema.Types.ObjectId,ref:"User",required:true},
    contentId:{type:mongoose.Schema.Types.ObjectId,ref:"Content",default:null},
    title:{type:String,required:true},
    // messages live inside the conversation (capped at 100 in the controller)
    messages:{type:[messageSchema],default:[]}
},
{
    timestamps:true
});

// the chat list: "this user's conversations, newest first"
conversationSchema.index({userId:1,updatedAt:-1});

const conversationModel=mongoose.model("Conversation",conversationSchema);

export default conversationModel;
