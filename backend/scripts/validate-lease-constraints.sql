-- Exercise lease constraints on temporary rows and roll back the test transaction.
BEGIN;

DO $$
DECLARE
  djinni_id text;
  dou_id text;

  run_id text := gen_random_uuid()::text;
  request_id uuid := gen_random_uuid();

  constraint_name text;

  token_hash text := repeat('a', 64);
BEGIN
  SELECT id INTO STRICT djinni_id
  FROM public.sources
  WHERE name = 'DJINNI';

  SELECT id INTO STRICT dou_id
  FROM public.sources
  WHERE name = 'DOU';

  -- This validator must run against an empty
  -- scrape_runs table at the current project stage.

  IF EXISTS (
    SELECT 1 FROM public.scrape_runs
  ) THEN
    RAISE EXCEPTION
      'Expected an empty scrape_runs table';
  END IF;

  -- 1. Valid RUNNING scrape.

  INSERT INTO public.scrape_runs (
    id,
    "requestId",
    "sourceId",
    status,
    trigger,
    "leaseTokenHash",
    "leaseExpiresAt"
  )
  VALUES (
    run_id,
    request_id,
    djinni_id,
    'RUNNING',
    'MANUAL',
    token_hash,
    NOW() + INTERVAL '5 minutes'
  );

  RAISE NOTICE
    '[PASS] Valid RUNNING scrape accepted';

  -- 2. Reject another RUNNING scrape for DJINNI.

  BEGIN
    INSERT INTO public.scrape_runs (
      id,
      "requestId",
      "sourceId",
      status,
      trigger,
      "leaseTokenHash",
      "leaseExpiresAt"
    )
    VALUES (
      gen_random_uuid()::text,
      gen_random_uuid(),
      djinni_id,
      'RUNNING',
      'MANUAL',
      token_hash,
      NOW() + INTERVAL '5 minutes'
    );

    RAISE EXCEPTION
      'Duplicate RUNNING scrape was accepted';

  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS
        constraint_name = CONSTRAINT_NAME;

      IF constraint_name <>
        'scrape_runs_one_running_per_source'
      THEN
        RAISE;
      END IF;

      RAISE NOTICE
        '[PASS] Duplicate RUNNING scrape rejected';
  END;

  -- 3. Another source can run independently.

  INSERT INTO public.scrape_runs (
    id,
    "requestId",
    "sourceId",
    status,
    trigger,
    "leaseTokenHash",
    "leaseExpiresAt"
  )
  VALUES (
    gen_random_uuid()::text,
    gen_random_uuid(),
    dou_id,
    'RUNNING',
    'MANUAL',
    token_hash,
    NOW() + INTERVAL '5 minutes'
  );

  RAISE NOTICE
    '[PASS] Independent source execution accepted';

  -- 4. RUNNING status requires a lease expiration.

  BEGIN
    UPDATE public.scrape_runs
    SET "leaseExpiresAt" = NULL
    WHERE id = run_id;

    RAISE EXCEPTION
      'RUNNING scrape without lease was accepted';

  EXCEPTION
    WHEN check_violation THEN
      GET STACKED DIAGNOSTICS
        constraint_name = CONSTRAINT_NAME;

      IF constraint_name <>
        'scrape_runs_lease_state_check'
      THEN
        RAISE;
      END IF;

      RAISE NOTICE
        '[PASS] Invalid lease state rejected';
  END;

  -- 5. Reject invalid token hashes.

  BEGIN
    UPDATE public.scrape_runs
    SET "leaseTokenHash" = 'invalid'
    WHERE id = run_id;

    RAISE EXCEPTION
      'Invalid token hash was accepted';

  EXCEPTION
    WHEN check_violation THEN
      GET STACKED DIAGNOSTICS
        constraint_name = CONSTRAINT_NAME;

      IF constraint_name <>
        'scrape_runs_hash_format_check'
      THEN
        RAISE;
      END IF;

      RAISE NOTICE
        '[PASS] Invalid token hash rejected';
  END;

  -- 6. Reject inconsistent execution counters.

  BEGIN
    UPDATE public.scrape_runs
    SET
      "jobsFetched" = 10,
      "jobsNormalized" = 5,
      "jobsRejected" = 1,
      "jobsDuplicates" = 0
    WHERE id = run_id;

    RAISE EXCEPTION
      'Inconsistent counters were accepted';

  EXCEPTION
    WHEN check_violation THEN
      GET STACKED DIAGNOSTICS
        constraint_name = CONSTRAINT_NAME;

      IF constraint_name <>
        'scrape_runs_execution_counts_check'
      THEN
        RAISE;
      END IF;

      RAISE NOTICE
        '[PASS] Inconsistent counters rejected';
  END;

  -- 7. Terminal run releases the unique
  -- RUNNING slot for its source.

  UPDATE public.scrape_runs
  SET
    status = 'FAILED',
    "leaseExpiresAt" = NULL,
    "finishedAt" = NOW()
  WHERE id = run_id;

  INSERT INTO public.scrape_runs (
    id,
    "requestId",
    "sourceId",
    status,
    trigger,
    "leaseTokenHash",
    "leaseExpiresAt"
  )
  VALUES (
    gen_random_uuid()::text,
    gen_random_uuid(),
    djinni_id,
    'RUNNING',
    'MANUAL',
    token_hash,
    NOW() + INTERVAL '5 minutes'
  );

  RAISE NOTICE
    '[PASS] New run accepted after previous completion';

  -- 8. Acquire request IDs must be unique.

  BEGIN
    UPDATE public.scrape_runs
    SET "requestId" = request_id
    WHERE "sourceId" = djinni_id
      AND status = 'RUNNING';

    RAISE EXCEPTION
      'Duplicate request ID was accepted';

  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS
        constraint_name = CONSTRAINT_NAME;

      IF constraint_name <>
        'scrape_runs_requestId_key'
      THEN
        RAISE;
      END IF;

      RAISE NOTICE
        '[PASS] Duplicate request ID rejected';
  END;

  RAISE NOTICE
    'LEASE DATABASE CONSTRAINTS VALIDATION: PASSED';
END;
$$;

ROLLBACK;

SELECT COUNT(*) AS scrape_runs_after_rollback
FROM public.scrape_runs;