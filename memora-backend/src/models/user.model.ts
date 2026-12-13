import mongoose from "mongoose";

interface userSchemaBody{
    username:string,
    password:string,
    lastActiveAt:Date,
    lastInactivityNotifiedAt:Date|null,
    calendarIcsUrl?:string,
    syncFestivals?:boolean,
    lastCalendarSyncAt?:Date
}

const userSchema = new mongoose.Schema <userSchemaBody>({
    username:{type:String,required:true,unique:true},
    password:{type:String,required:true},
    // updated by authMiddleware (max once an hour), used by the Saturday nudge
    lastActiveAt:{type:Date,default:Date.now},
    // stops a second nudge in the same week
    lastInactivityNotifiedAt:{type:Date,default:null},
    calendarIcsUrl:{type:String,default:"",select:false},
    syncFestivals:{type:Boolean,default:false},
    lastCalendarSyncAt:{type:Date}
});

const userModel=mongoose.model("User",userSchema);

export default userModel;