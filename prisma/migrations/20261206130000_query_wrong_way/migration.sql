-- "What?" can also ask whether a paired type (Sire of / Childe of) was picked the wrong way around.
ALTER TYPE "QueryReason" ADD VALUE 'WRONG_WAY' BEFORE 'UNCLEAR';
