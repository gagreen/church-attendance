'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { changePassword, type ChangePasswordState } from '@/app/actions/account';
import {
  resendConfirmation,
  signInWithPassword,
  signUp,
  type PasswordSignInState,
  type ResendState,
  type SignUpState,
} from '@/app/actions/auth';
import { Field, inputClass, primaryButtonClass, secondaryButtonClass } from '@/components/shared/ui';
import { PASSWORD_MIN_LENGTH } from '@/lib/auth/passwordRules';

// 16px 글자: iOS Safari가 작은 입력란에 포커스할 때 화면을 확대하지 않게 한다.
const authInputClass = `${inputClass} h-11 text-base`;
const submitClass = `${primaryButtonClass} h-11 w-full text-base`;

function ErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      {message}
    </p>
  );
}

export function PasswordLoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<PasswordSignInState, FormData>(signInWithPassword, {});

  return (
    <div className="flex w-full flex-col gap-3">
      <form action={formAction} className="flex flex-col gap-3">
        {next && <input type="hidden" name="next" value={next} />}
        <Field label="이메일">
          <input type="email" name="email" required autoComplete="email" inputMode="email" className={authInputClass} />
        </Field>
        <Field label="비밀번호">
          <input type="password" name="password" required autoComplete="current-password" className={authInputClass} />
        </Field>
        <button type="submit" disabled={pending} className={submitClass}>
          {pending ? '로그인 중…' : '이메일로 로그인'}
        </button>
        <ErrorText message={state.error} />
      </form>
      {state.unconfirmedEmail && <ResendConfirmationForm key={state.unconfirmedEmail} email={state.unconfirmedEmail} />}
    </div>
  );
}

// 가입 확인 메일 다시 보내기. email이 주어지면 그 주소로 보내고, 없으면 주소를 입력받는다.
export function ResendConfirmationForm({ email }: { email?: string }) {
  const [state, formAction, pending] = useActionState<ResendState, FormData>(resendConfirmation, {});

  return (
    <form action={formAction} className="flex flex-col gap-2 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
      {email ? (
        <input type="hidden" name="email" value={email} />
      ) : (
        <Field label="가입한 이메일">
          <input type="email" name="email" required autoComplete="email" inputMode="email" className={authInputClass} />
        </Field>
      )}
      <button type="submit" disabled={pending} className={secondaryButtonClass}>
        {pending ? '보내는 중…' : '확인 메일 다시 보내기'}
      </button>
      {state.sent && (
        <p role="status" className="text-xs text-zinc-600 dark:text-zinc-300">
          가입된 이메일이면 확인 메일을 다시 보냈습니다. 받은편지함과 스팸함을 확인해 주세요.
        </p>
      )}
      <ErrorText message={state.error} />
    </form>
  );
}

export function SignUpForm() {
  const [state, formAction, pending] = useActionState<SignUpState, FormData>(signUp, {});

  if (state.sentTo) {
    return (
      <div className="flex flex-col gap-3 text-sm">
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span className="font-medium break-all">{state.sentTo}</span>(으)로 확인 메일을 보냈습니다. 메일의 링크를 눌러야 로그인할 수
          있습니다.
        </p>
        <p className="text-xs text-zinc-500">
          메일이 안 보이면 스팸함을 확인해 주세요. 이미 가입한 이메일이면 새 메일이 오지 않을 수 있습니다 — 로그인 화면에서 바로
          로그인해 보세요.
        </p>
        <ResendConfirmationForm email={state.sentTo} />
        <Link href="/login" className="text-center text-sm text-zinc-600 underline dark:text-zinc-300">
          로그인 화면으로
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Field label="이름">
        <input type="text" name="name" required maxLength={50} autoComplete="name" className={authInputClass} />
      </Field>
      <Field label="이메일">
        <input type="email" name="email" required autoComplete="email" inputMode="email" className={authInputClass} />
      </Field>
      <NewPasswordFields />
      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? '가입 중…' : '가입하기'}
      </button>
      <ErrorText message={state.error} />
    </form>
  );
}

function NewPasswordFields() {
  return (
    <>
      <Field label={`비밀번호 (${PASSWORD_MIN_LENGTH}자 이상)`}>
        <input
          type="password"
          name="password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          autoComplete="new-password"
          className={authInputClass}
        />
      </Field>
      <Field label="비밀번호 확인">
        <input
          type="password"
          name="passwordConfirm"
          required
          minLength={PASSWORD_MIN_LENGTH}
          autoComplete="new-password"
          className={authInputClass}
        />
      </Field>
    </>
  );
}

export function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState<ChangePasswordState, FormData>(changePassword, {});

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <NewPasswordFields />
      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? '저장 중…' : '비밀번호 변경'}
      </button>
      <ErrorText message={state.error} />
    </form>
  );
}
