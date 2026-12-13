import mongoose from "mongoose";

export const reminderStatus=["pending","sent"] as const;

interface reminderSchemaBody {
    userId:mongoose.Types.ObjectId;
    contentId:mongoose.Types.ObjectId;
    remindAt:Date;
    days:number;
    note:string;
    status:(typeof reminderStatus)[number];
    sentAt:Date|null;
}

const reminderSchema=new mongoose.Schema<reminderSchemaBody>({
    userId:{type:mongoose.Schema.Types.ObjectId,ref:"User",required:true},
    contentId:{type:mongoose.Schema.Types.ObjectId,ref:"Content",required:true},
    // always 12:00 PM IST, so all reminders of one day go out together
    remindAt:{type:Date,required:true},
    days:{type:Number,required:true,min:1,max:365},
    note:{type:String,default:""},
    status:{type:String,enum:reminderStatus,default:"pending"},
    sentAt:{type:Date,default:null}
},
{
    timestamps:true
});

// the daily job asks: "pending reminders that are due"
reminderSchema.index({status:1,remindAt:1});
// one pending reminder per note (sent ones don't count)
reminderSchema.index({userId:1,contentId:1},{unique:true,partialFilterExpression:{status:"pending"}});

const reminderModel=mongoose.model("Reminder",reminderSchema);

export default reminderModel;
