<?php

namespace App\Http\Controllers;

use App\DTOs\Transfer\StoreTransferData;
use App\Interfaces\Services\ITransferService;
use App\Models\Transfer;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

class TransferController extends Controller
{
    public function __construct(
        protected ITransferService $service,
    ) {}

    public function store(Request $request, StoreTransferData $data): RedirectResponse
    {
        $this->service->create((string) $request->user()?->getAuthIdentifier(), $data);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Transferência feita.']);

        return back();
    }

    public function destroy(Request $request, Transfer $transfer): RedirectResponse
    {
        abort_unless($transfer->user_id === (string) $request->user()?->getAuthIdentifier(), 404);

        $this->service->delete($transfer);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Transferência desfeita.']);

        return back();
    }
}
