-- Raise the study-covers limit from 3 MB to 5 MB (the human's request, 2026-11-29). The bucket was
-- created by 20261128185055_study_covers_bucket.sql, which is already applied on the cloud, so the
-- change is a new migration. ingest-study and apps-script/Code.gs use the same 5 MB limit.
update storage.buckets
   set file_size_limit = 5242880
 where id = 'study-covers';
