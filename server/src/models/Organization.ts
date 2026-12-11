import { Schema, Types, model } from 'mongoose';

/** A company. Marga has Avenger's as its parent (parentId). */
export interface ICompany {
  name: string;
  code: string;
  parentId?: Types.ObjectId | null;
  isActive: boolean;
}

/** A department belongs to one company. */
export interface IDepartment {
  companyId: Types.ObjectId;
  name: string;
  isActive: boolean;
}

/** A job title belongs to one department. (Access level is separate and comes in Part B.) */
export interface IJobTitle {
  departmentId: Types.ObjectId;
  name: string;
  isActive: boolean;
}

const companySchema = new Schema<ICompany>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    code: { type: String, required: true, trim: true, uppercase: true, unique: true },
    parentId: { type: Schema.Types.ObjectId, ref: 'Company', default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

const departmentSchema = new Schema<IDepartment>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
    name: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
departmentSchema.index({ companyId: 1, name: 1 }, { unique: true });

const jobTitleSchema = new Schema<IJobTitle>(
  {
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    name: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
jobTitleSchema.index({ departmentId: 1, name: 1 }, { unique: true });

export const Company = model<ICompany>('Company', companySchema);
export const Department = model<IDepartment>('Department', departmentSchema);
export const JobTitle = model<IJobTitle>('JobTitle', jobTitleSchema);