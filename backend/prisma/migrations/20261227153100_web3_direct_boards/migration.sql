-- Keep public job board publications distinct from employer-hosted copies.
ALTER TYPE "JobSource" ADD VALUE 'WEB3_CAREER';
ALTER TYPE "JobSource" ADD VALUE 'FIND_WEB3';
