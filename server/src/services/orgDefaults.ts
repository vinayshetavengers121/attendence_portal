import { Types } from 'mongoose';
import { Company, Department, JobTitle } from '../models';

type Plan = Record<string, string[]>;

const avengersPlan: Plan = {
  Development: ['Software Developer', 'Senior Software Developer', 'Development Team Lead', 'Development Manager'],
  'Quality Assurance': ['QA Tester', 'QA Team Lead'],
  Product: ['Product Manager', 'Product Owner'],
  'Human Resources': ['HR Executive', 'HR Manager'],
  Sales: ['Sales Executive', 'Sales Manager'],
  Finance: ['Accountant', 'Finance Manager'],
  Management: ['CEO', 'CFO'],
};

const margaPlan: Plan = {
  'Video & Creative': ['Video Editor', 'Poster Designer', 'Graphic Designer', 'Creative Team Lead'],
  'Social Media': ['Social Media Handler', 'Social Media Manager'],
  'Digital Marketing': ['SEO Specialist', 'Digital Marketing Manager'],
  Management: ['CMO'],
};

async function addPlan(companyId: Types.ObjectId, plan: Plan) {
  for (const [deptName, titles] of Object.entries(plan)) {
    const dept = await Department.create({ companyId, name: deptName });
    await JobTitle.insertMany(titles.map((name) => ({ departmentId: dept._id, name })));
  }
}

/** Creates the two companies with starter departments and job titles. Does nothing if companies already exist. */
export async function ensureOrgDefaults(): Promise<boolean> {
  if ((await Company.countDocuments()) > 0) return false;

  const parent = await Company.create({ name: "Avenger's Software House", code: 'AVENGERS' });
  await addPlan(parent._id, avengersPlan);

  const child = await Company.create({ name: 'Marga', code: 'MARGA', parentId: parent._id });
  await addPlan(child._id, margaPlan);

  return true;
}