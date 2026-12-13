import mongoose from "mongoose";

interface userSchemaBody{
    username:string,
    password:string,
    calendarIcsUrl?:string,
    syncFestivals?:boolean,
    lastCalendarSyncAt?:Date
}

const userSchema = new mongoose.Schema <userSchemaBody>({
    username:{type:String,required:true,unique:true},
    password:{type:String,required:true},
    calendarIcsUrl:{type:String,default:"",select:false},
    syncFestivals:{type:Boolean,default:false},
    lastCalendarSyncAt:{type:Date}
});

const userModel=mongoose.model("User",userSchema);

export default userModel;