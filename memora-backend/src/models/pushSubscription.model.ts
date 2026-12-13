import mongoose from "mongoose";

interface pushSubscriptionSchemaBody {
    userId:mongoose.Types.ObjectId;
    endpoint:string;
    keys:{
        p256dh:string;
        auth:string;
    };
}

const pushSubscriptionSchema=new mongoose.Schema<pushSubscriptionSchemaBody>({
    userId:{type:mongoose.Schema.Types.ObjectId,ref:"User",required:true,index:true},
    // one browser has one endpoint, so it's unique across all users
    endpoint:{type:String,required:true,unique:true},
    keys:{
        p256dh:{type:String,required:true},
        auth:{type:String,required:true}
    }
},
{
    timestamps:true
});

const pushSubscriptionModel=mongoose.model("PushSubscription",pushSubscriptionSchema);

export default pushSubscriptionModel;
