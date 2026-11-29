import { useEffect, useState } from 'react';
import { toDataURL } from 'qrcode';

interface JoinCookbookQrProps {
    value: string;
}

/** QR image for the join dialog. Loaded only with this lazy chunk. */
export default function JoinCookbookQr({ value }: JoinCookbookQrProps) {
    const [dataUrl, setDataUrl] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        setDataUrl(null);
        setFailed(false);
        toDataURL(value, { margin: 1, width: 240, errorCorrectionLevel: 'M' })
            .then((url) => {
                if (!cancelled) setDataUrl(url);
            })
            .catch(() => {
                if (!cancelled) setFailed(true);
            });
        return () => {
            cancelled = true;
        };
    }, [value]);

    if (failed) {
        return (
            <p role="status" data-testid="join-cookbook-qr-error" className="text-sm text-stone-600">
                QR code could not be generated. Copy the link instead.
            </p>
        );
    }

    if (!dataUrl) {
        return (
            <p role="status" data-testid="join-cookbook-qr-loading" className="text-sm text-stone-500">
                Generating QR code…
            </p>
        );
    }

    return (
        <img
            src={dataUrl}
            width={240}
            height={240}
            alt="QR code that opens the cookbook"
            data-testid="join-cookbook-qr"
            className="h-60 w-60 rounded-2xl border border-stone-200 bg-white p-2"
        />
    );
}
