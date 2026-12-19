import mongoose from "mongoose";

export const eventCategory=["birthday","festival","exam","travel","work","shopping","other"] as const;
export const eventSources=["manual","personal_ics","festival_ics"] as const;

interface eventSchemaBody {
    title:string;
    description?:string;
    eventDate:Date;
    category:string;
    source:string;
    externalUid?:string;
    embedding?:number[];
    userId:mongoose.Types.ObjectId;
};

const eventSchema=new mongoose.Schema<eventSchemaBody>({
    title:{type:String,required:true},
    description:{type:String,default:""},
    eventDate:{type:Date,required:true},
    category:{type:String,enum:eventCategory,default:"other"},
    source:{type:String,enum:eventSources,default:"manual"},
    externalUid:{type:String},
    embedding:{type:[Number],default:[],select:false},
    userId:{type:mongoose.Schema.Types.ObjectId,ref:"User",required:true}
},{
    timestamps:true
});

eventSchema.index({userId:1,eventDate:1});
// only synced events (they have an externalUid) must be unique, manual events have none
eventSchema.index({userId:1,source:1,externalUid:1},{unique:true,partialFilterExpression:{externalUid:{$type:"string"}}});

const eventModel=mongoose.model("Event",eventSchema);

export default eventModel;
